# CinemaSeat — IEEE CS Hackathon (CUET_ByteBrains)

A cinema seat-booking system that proves the canonical ticket-system guarantee:
**"no matter how many users click at once, no seat is ever sold twice."**

The repository ships with:

- a **Node.js + Express** REST API (`backend/src/server.js`),
- a **PostgreSQL** schema and demo data (`database/init.sql`, `database/seed.sql`),
- an in-process **background worker** that releases expired holds and cancels abandoned payments (`backend/src/worker.js`),
- a vanilla-JS **frontend** served by the same Express server (`frontend/`),
- a **mock payment gateway** (`asifmahmoud414/mock-gateway:latest`) for HMAC-signed webhook callbacks,
- a **concurrency test** (`tests/concurrency.js`) that fires N parallel buyers at the same seat and asserts exactly one wins.

## Quick start

```bash
# 1. Build & start the stack (DB + backend + mock gateway)
docker compose up --build

# 2. Confirm the backend is live
curl -s http://localhost:3000/health
# -> {"status":"ok","db":"ok","uptime_s":...}

# 3. Open the UI
# http://localhost:3000/
```

If you change `database/init.sql` or `database/seed.sql` and want them re-applied, drop the `db_data` volume first:

```bash
docker compose down -v
docker compose up --build
```

### Run the backend outside Docker (dev mode)

The Express app + worker live in `backend/`. There is **no** `server.js`
at the repo root — only the backend has one. From the repo root:

```bash
cd backend
npm install        # only first time; installs pg, express, helmet, ...
npm start          # node src/server.js
# or: npm run dev  # nodemon auto-reload
```

Run the concurrency test from the repo root once the server is up:

```bash
node tests/concurrency.js        # default: 25 concurrent buyers
N=100 node tests/concurrency.js  # bigger hammer
```

## API reference

| Method | Path                              | Purpose                                  |
|--------|-----------------------------------|------------------------------------------|
| GET    | `/health`                         | Liveness probe                           |
| GET    | `/api/movies`                     | List movies                              |
| GET    | `/api/movies/:movieId/showtimes`  | Showtimes for a movie                    |
| GET    | `/api/showtimes`                  | Showtimes (filters: `movieId`, `theatreId`, `date`) |
| GET    | `/api/showtimes/:showtimeId/seats`| Seat map (also reaps expired holds)      |
| POST   | `/api/holds`                      | Atomically hold a seat (201 + `BK\d+` ref) |
| POST   | `/api/payments`                   | Create payment intent + return gateway URL |
| POST   | `/api/payments/callback`          | Idempotent gateway webhook               |
| GET    | `/api/bookings/:bookingRef`       | Current booking + payment status         |
| POST   | `/api/otp/send`                   | Proxy to gateway + dev fallback          |
| POST   | `/api/otp/verify`                 | Verify the code                          |

### Hold a seat — exact request

```bash
curl -s -X POST http://localhost:3000/api/holds \
  -H 'Content-Type: application/json' \
  -d '{
        "showtimeId": 1,
        "seatId":     42,
        "userId":     "demo-user-1",
        "phone":      "+8801712345678"
      }'
```

Response (201):

```json
{
  "success": true,
  "bookingRef": "BK101",
  "showtimeId": 1,
  "seatId":     42,
  "seatNumber": "D7",
  "status":     "HELD",
  "holdExpiresAt": "2026-01-15T12:35:00.000Z"
}
```

If the seat is already held or sold you get `409`:

```json
{ "error": "seat_unavailable", "message": "Seat is HELD by another customer" }
```

### Start a payment — exact request

```bash
curl -s -X POST http://localhost:3000/api/payments \
  -H 'Content-Type: application/json' \
  -d '{
        "bookingRef": "BK101",
        "method":     "bkash",
        "phone":      "+8801712345678"
      }'
```

Response (201) — `gatewayUrl` is the page the browser opens to complete the
payment:

```json
{
  "paymentId":  "pay_a1b2c3d4",
  "bookingRef": "BK101",
  "amount":     450,
  "currency":   "BDT",
  "status":     "PENDING",
  "gatewayUrl": "http://gateway:9000/checkout?payment_id=pay_a1b2c3d4"
}
```

### Gateway callback (idempotent)

The mock gateway (or any replacement) posts back to `/api/payments/callback`
with:

```json
{ "event_id": "evt_abc123", "paymentId": "pay_a1b2c3d4", "status": "SUCCEEDED" }
```

The backend records every `event_id` in the `processed_events` table under a
`UNIQUE` constraint. A duplicate POST returns `200` with `duplicate: true` and
the original `bookingStatus` — no booking is ever applied twice.

### Fetch a seat map — exact request

```bash
curl -s http://localhost:3000/api/showtimes/1/seats
```

Each seat object:

```json
{
  "id": 42,
  "row": "D",
  "seatNumber": 7,
  "category": "PREMIUM",
  "price": 450,
  "status": "AVAILABLE",
  "holdExpiresAt": null
}
```

`status` is one of `AVAILABLE`, `HELD`, `SOLD`.

### Start a payment (see above for the live example)

The repository ships a complete payment flow that goes
`POST /api/holds` → `POST /api/payments` → user redirected to `gatewayUrl` →
gateway posts back to `POST /api/payments/callback`. Frontend code in
`frontend/js/app.js` chains these calls and polls `/api/bookings/:ref` until
`payment_status === "PAID"`.

## Concurrency test (Scenario A)

```bash
docker compose up -d                # start the stack
curl -s http://localhost:3000/health # wait until this is 200
node tests/concurrency.js            # default: 25 concurrent buyers
# or
N=100 node tests/concurrency.js      # bigger hammer
```

Expected output (last line):

```
PASS: no double-booking — oversell prevented
```

If the test fails the script exits non-zero so it can be wired into CI.

## Architecture

```
┌──────────────┐        ┌──────────────────────────┐        ┌────────────┐
│  Browser UI  │ <────► │  Express (server.js)     │ <────► │ PostgreSQL │
│  (frontend/) │  HTTP  │   ├ REST /api/*          │   SQL  │  (db)      │
│  vanilla JS  │        │   ├ /api/payments/      │        └────────────┘
│   │   callback (HMAC)    │
└──────────────┘        │   └ express.static SPA   │               ▲
                        │                          │               │
                        │   In-process worker      │ ─── tick ──────┘
                        │   (worker.js)            │
                        └────────────┬─────────────┘
                                     │ webhook (HMAC)
                                     ▼
                          ┌────────────────────┐
                          │  mock-gateway      │
                          │  (port 9000)       │
                          └────────────────────┘
```

### Concurrency strategy

The single source of truth is the `seat_status` table. A hold is **not** a
read-then-write; it is one atomic SQL statement:

```sql
UPDATE seat_status
   SET status='HELD',
       held_by=$2,
       held_at=NOW(),
       hold_expires_at = NOW() + ($3 || ' seconds')::interval,
       updated_at=NOW()
 WHERE seat_id = $1
   AND ( status='AVAILABLE'
         OR (status='HELD' AND hold_expires_at < NOW()) )
RETURNING seat_id, hold_expires_at;
```

If the row count is 0 the seat was either sold or held by someone else and
the API returns `409 seat_unavailable`. PostgreSQL's row-level lock makes
this safe under any concurrency.

A background worker (`backend/src/worker.js`) runs every 30 s and:

1. resets `HELD` rows whose `hold_expires_at < NOW()` back to `AVAILABLE`,
2. cancels bookings that have been `PENDING` for more than 5 minutes and
   frees the seat back into the pool.

See [`DECISIONS.md`](./DECISIONS.md) for the full design rationale.

## Environment variables

| Var                  | Default                                       | Purpose                                |
|----------------------|-----------------------------------------------|----------------------------------------|
| `PORT`               | `3000`                                        | Express listen port                    |
| `DATABASE_URL`       | `postgresql://cinemaseat:cinemaseat@db/cinemaseat` | Postgres connection                |
| `HOLD_TTL_SECONDS`   | `300`                                         | How long a seat hold stays alive       |
| `PAYMENT_TIMEOUT_MS` | `300000`                                      | After this, pending payments cancel    |
| `WORKER_INTERVAL_MS` | `30000`                                       | Background-worker tick rate            |
| `WORKER_DISABLED`    | `0`                                           | Set to `1` to disable the worker       |
| `GATEWAY_SECRET`     | `z2p-2026-secret`                             | HMAC-SHA256 secret for webhook verify  |
| `GATEWAY_BASE_URL`   | `http://gateway:9000`                         | Mock-gateway base URL                  |
| `BACKEND_PUBLIC_URL` | `http://localhost:3000`                       | Used to build the gateway callback URL |
| `SERVICE_FEE`        | `0`                                           | Flat service fee added to the price    |
| `CURRENCY`           | `BDT`                                         | Sent to the gateway in /api/payments   |
| `FRONTEND_ORIGIN`    | `*`                                           | CORS origin(s) — comma-separated list  |

## Project layout

```
CUET_ByteBrains_IEEECS/
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   └── src/
│       ├── server.js    # Express + worker boot
│       ├── db.js        # pg pool
│       └── worker.js    # hold-expiry + payment-timeout cleanup
├── database/
│   ├── init.sql         # schema
│   └── seed.sql         # demo data
├── frontend/
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── app.js
│       ├── apiService.js  # single gateway to the backend
│       ├── config.js
│       └── mockData.js
├── tests/
│   └── concurrency.js   # oversell-prevention test
├── docker-compose.yml
├── README.md
└── DECISIONS.md
```

## Demo script (2 minutes)

```bash
# Terminal A
docker compose up --build

# Terminal B — confirm health
curl -s http://localhost:3000/health

# Terminal B — concurrency demo (asserts no oversell)
node tests/concurrency.js

# Browser
open http://localhost:3000
# pick a movie -> showtime -> seat -> pay -> gateway screen
```