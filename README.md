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

## API reference

| Method | Path                              | Purpose                                  |
|--------|-----------------------------------|------------------------------------------|
| GET    | `/health`                         | Liveness + DB ping                       |
| GET    | `/api/movies`                     | List movies                              |
| GET    | `/api/movies/:id`                 | Single movie                             |
| GET    | `/api/showtimes`                  | Showtimes (filters: `movieId`, `date`)   |
| GET    | `/api/showtimes/:id/seats`        | Seat map for one showtime                |
| POST   | `/api/seats/hold`                 | Atomic seat hold (returns `bookingRef`)  |
| POST   | `/api/payment/charge`             | Create payment intent + return gateway URL |
| POST   | `/webhooks/payment`               | Gateway callback (HMAC-verified)         |
| GET    | `/api/bookings/:ref`              | Booking status                           |
| POST   | `/api/otp/send`                   | Send login OTP                           |
| POST   | `/api/otp/verify`                 | Verify OTP                               |

### Hold a seat — exact request

```bash
curl -s -X POST http://localhost:3000/api/seats/hold \
  -H 'Content-Type: application/json' \
  -d '{
        "seatId": 42,
        "userId": "demo-user-1",
        "phone":  "+8801712345678"
      }'
```

Response:

```json
{
  "bookingRef": "bk_8d2f...",
  "booking_ref": "bk_8d2f...",
  "seatId": 42,
  "expiresAt": "2026-01-15T12:35:00.000Z",
  "ttlSeconds": 300
}
```

If the seat is already held or sold you get `409 seat_unavailable`:

```json
{ "error": "seat_unavailable", "message": "Seat is held or sold" }
```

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

### Start a payment

```bash
curl -s -X POST http://localhost:3000/api/payment/charge \
  -H 'Content-Type: application/json' \
  -d '{
        "booking_ref": "bk_8d2f...",
        "method":      "bkash",
        "phone":       "+8801712345678",
        "idempotency_key": "bk_8d2f...:bkash"
      }'
```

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
│  vanilla JS  │        │   ├ /webhooks/payment    │        └────────────┘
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
| `GATEWAY_URL`        | `http://gateway:9000`                         | Mock-gateway base URL                  |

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