# CinemaSeat

A microservices-based cinema ticket-booking platform built for the **Zero to Production, Phase 2** hackathon (IEEE Computer Society, CUET Student Branch Chapter × Poridhi.io).

Users pick a movie, a showtime, a seat, verify ownership with an OTP, pay through a third-party gateway, and watch the booking flip from `HELD` → `OTP_VERIFIED` → `CONFIRMED` in real time.

## Architecture at a glance

```
┌──────────────────────────────────────────────────────────────────────┐
│                         Browser (React 19)                            │
└──────────────────────────────────────────────────────────────────────┘
                                  │
                                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│           Nginx  (port 8090 — single public entry)                    │
│  /  /index.html      → static SPA                                    │
│  /api/movies         → catalog-service                                │
│  /api/shows          → booking-service                                │
│  /api/bookings       → booking-service                                │
│  /api/internal/      → booking-service (service-to-service)           │
│  /api/checkout/      → checkout-service                               │
└──────────────────────────────────────────────────────────────────────┘
        │              │                │                  │
        ▼              ▼                ▼                  ▼
┌────────────┐  ┌────────────────┐ ┌────────────────────┐ ┌──────────────────┐
│  catalog   │  │    booking     │ │      checkout      │ │  mock-gateway    │
│  (3001)    │  │    (3002)      │ │      (3003)        │ │     (9000)       │
│            │  │  + worker      │ │  + worker          │ │                  │
└────────────┘  └────────────────┘ └────────────────────┘ └──────────────────┘
        │              │                │
        ▼              ▼                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                Postgres  (one instance, three schemas)               │
│             catalog.*    booking.*    checkout.*                      │
└──────────────────────────────────────────────────────────────────────┘
```

Each service owns its data. Cross-service data flow happens over HTTP, never via shared joins.

## Repository layout

```
cinemaseat/
├── docker-compose.yml           7 services wired for local dev + CI
├── .env                         shared env (DB creds, gateway URL, callback URLs)
├── nginx/
│   └── nginx.conf               public gateway; rewrites /api/* → upstream paths
├── services/
│   ├── catalog-service/         read-mostly reference data (movies, showtimes)
│   ├── booking-service/         seat holds + reservations + payment-event ledger
│   └── checkout-service/        OTP relay, payment queue, worker, webhooks
├── frontend/
│   ├── src/App.jsx              full booking state machine UI
│   ├── src/api.js               single API base URL (/api)
│   ├── vite.config.js           dev proxy /api → http://localhost:8090
│   ├── Dockerfile               two-stage Node build → nginx runtime
│   └── nginx.conf               SPA fallback, gzip, asset cache
├── database/
│   ├── 00-create-databases.sql  schemas, tables, seed data
│   └── 01-mock-columns.sql      mock_mode + mock_force columns on payment_jobs
├── .gw-probe/server.js          the supplied mock payment + OTP gateway
├── tests/seat-race.js           concurrency probe for show_seats
├── .github/workflows/           CI placeholders
├── DECISIONS.md                 architecture decision records
└── README.md                    this file
```

## Services

| Service         | Port (host) | Internal role                                      |
| --------------- | ----------- | -------------------------------------------------- |
| nginx (entry)   | **8090**    | Reverse proxy; serves SPA + `/api/*`               |
| catalog-service | 3001        | `GET /movies`, `GET /movies/:id/showtimes`         |
| booking-service | 3002        | `GET /shows/:id/seats`, `POST .../hold`, webhooks  |
| checkout-service| 3003        | OTP + payment endpoints, payment webhook           |
| mock-gateway    | 9000        | Third-party payment + OTP provider (not exposed)   |
| postgres        | 5432        | Single DB instance, three schemas                  |

> **Port 8090, not 80.** Port 8080 is held by `MTAgentService` on the developer machine (SCM-managed by Trend Micro). Nginx was bound to `:8090` for the same reason.

## Quick start

### Prerequisites

- Docker Desktop with Compose v2
- Node.js 20+ (only if you want to run the frontend outside Docker for hot-reload)

### Run the stack

```bash
docker compose up -d --build
docker compose ps          # confirm 7 services are running (not just "Created")
curl http://localhost:8090/health
curl http://localhost:8090/api/movies
```

Then open <http://localhost:8090> for the SPA.

### Run the frontend in dev mode (hot reload)

```bash
cd frontend
npm install
npm run dev                # Vite serves the SPA on http://localhost:5173
```

Vite proxies `/api` to `http://localhost:8090`, so the browser hits a same-origin path and avoids CORS.

## End-to-end booking flow

1. **Browse** — `GET /api/movies` → list of films
2. **Pick a showtime** — `GET /api/movies/:id/showtimes`
3. **See seats** — `GET /api/shows/:showId/seats` (also sweeps stale `HELD` rows whose hold expired)
4. **Hold** — `POST /api/shows/:showId/seats/:seatId/hold` → `BK-<uuid>`, `hold_token`, `expires_at`
   - Status returns `409` if the seat is already taken (atomic `UPDATE … WHERE AVAILABLE`)
   - Holds are time-limited (default 30 s); the frontend shows a countdown
5. **Send OTP** — `POST /api/checkout/bookings/:ref/otp/send` → gateway stores an OTP, calls back to `/api/checkout/webhooks/otp`
6. **Verify OTP** — `POST /api/checkout/bookings/:ref/otp/verify` → gateway returns `{verified:true}` and the booking flips to `OTP_VERIFIED`
7. **Pay** — `POST /api/checkout/bookings/:ref/pay` → a `payment_jobs` row is queued
8. **Worker** — polls every 1.5 s, calls gateway `/charge`, stores `gateway_payment_id`
9. **Webhook** — gateway POSTs `/api/checkout/webhooks/payment` with a signed, **possibly duplicate** event
   - Idempotent insert on `event_id`; `SUCCEEDED` flips the booking + seat to `CONFIRMED` / `SOLD`
   - `FAILED` returns the seat to `AVAILABLE` and sets `PAYMENT_FAILED`
10. **Poll** — `GET /api/bookings/:ref` → frontend polls every 1.5 s and renders the new status

## API surface

All paths below are reached through nginx on `:8090`. The internal service ports (`:3001`, `:3002`, `:3003`) are **not** exposed to the host.

| Method | Path                                          | Service  | Purpose                                          |
| ------ | --------------------------------------------- | -------- | ------------------------------------------------ |
| GET    | `/`                                           | nginx    | Service banner JSON                              |
| GET    | `/health`                                     | booking  | Health probe (proxies to booking `/health`)      |
| GET    | `/api/movies`                                 | catalog  | List movies                                      |
| GET    | `/api/movies/:id/showtimes`                   | catalog  | Showtimes for a movie                            |
| GET    | `/api/shows/:showId/seats`                    | booking  | Seats + status; sweeps stale holds               |
| POST   | `/api/shows/:showId/seats/:seatId/hold`       | booking  | Hold a seat (atomic, 30 s TTL)                   |
| GET    | `/api/bookings/:ref`                          | booking  | Read booking status                              |
| POST   | `/api/internal/bookings/:ref/otp-verified`    | booking  | Internal: checkout flips HELD → OTP_VERIFIED     |
| POST   | `/api/internal/payment-events`                | booking  | Internal: checkout relays payment webhooks       |
| POST   | `/api/checkout/bookings/:ref/otp/send`        | checkout | Request OTP from gateway                         |
| POST   | `/api/checkout/bookings/:ref/otp/verify`      | checkout | Verify OTP, then call booking internal           |
| POST   | `/api/checkout/bookings/:ref/pay`             | checkout | Queue a payment job                              |
| POST   | `/api/checkout/webhooks/otp`                  | checkout | Gateway calls back with OTP event                |
| POST   | `/api/checkout/webhooks/payment`              | checkout | Gateway calls back with payment event (signed)   |

## Mock-gateway cheat codes

The mock gateway (`.gw-probe/server.js`) imitates a real provider: slow callbacks, occasional failures, and at-least-once delivery. You can pin its behaviour per request using two headers on `POST /api/checkout/bookings/:ref/pay` (or directly on the gateway `/charge` and OTP endpoints):

| Header          | Value          | Effect                                            |
| --------------- | -------------- | ------------------------------------------------- |
| `X-Mock-Mode`   | `deterministic` | 2-second callback, **no** random failures, OTP=`123456` |
| `X-Mock-Force`  | `fail`         | Gateway returns `FAILED`                          |
| `X-Mock-Force`  | `duplicate`    | Gateway fires the same `event_id` twice           |
| `X-Mock-Force`  | `timeout`      | Gateway hangs then drops the connection           |
| `X-Mock-Force`  | `race`         | Callback fires **before** the `/charge` response  |

Header-forwarding lives in `checkout-service/src/server.js`. The values are also persisted on `payment_jobs.mock_mode` / `mock_force` (`database/01-mock-columns.sql`) so the background worker re-uses them.

## Verification recipe

```bash
# 1. Hold a seat
curl -s -X POST http://localhost:8090/api/shows/1/seats/1/hold \
  -H 'Content-Type: application/json' | jq

# 2. Send OTP, then verify with the deterministic code
BK=<ref>
curl -s -X POST http://localhost:8090/api/checkout/bookings/$BK/otp/send \
  -H 'Content-Type: application/json' \
  -d '{"phone":"+8801700000000"}'
curl -s -X POST http://localhost:8090/api/checkout/bookings/$BK/otp/verify \
  -H 'Content-Type: application/json' \
  -d '{"code":"123456"}'

# 3. Pay, then poll status until CONFIRMED
curl -s -X POST http://localhost:8090/api/checkout/bookings/$BK/pay
for i in 1 2 3 4 5; do
  curl -s http://localhost:8090/api/bookings/$BK; echo
  sleep 1.5
done
```

The frontend wraps the same calls and shows the status badge updating in place.

## CI

`.github/workflows/` is scaffolded for Docker-based CI but not yet wired to a runner. Each service builds independently and the stack comes up with `docker compose up --build`.

## Team notes

- The repo root has several helper scripts (`flow.ps1`, `events.ps1`, `reset.ps1`, …) used during integration. They are not part of the running stack.
- The `frontend/dist/`, `frontend/vite-*.log` and other diagnostic files are generated locally and ignored.
- See `DECISIONS.md` for the rationale behind every architectural choice.

---

Built for **Zero to Production, Phase 2** — IEEE CS Society, CUET SB Chapter × Poridhi.io.