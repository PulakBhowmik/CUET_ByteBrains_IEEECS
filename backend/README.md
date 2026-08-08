# CinemaSeat — Backend

Node.js + Express backend for the CinemaSeat booking demo.
In-memory data layer with a clean repository boundary so PostgreSQL can be
swapped in without touching services or controllers.

## Run locally

```bash
cd backend
cp .env.example .env       # adjust if you need to
npm install
npm run dev                # http://localhost:3000
```

## Test

```bash
npm test
```

Tests are written with the built-in `node:test` runner and `supertest`. No
test framework required.

## Docker

```bash
docker build -t cinemaseat-backend .
docker run --rm -p 3000:3000 --env-file .env cinemaseat-backend
```

## API

| Method | Path                                | Purpose                                  |
|--------|-------------------------------------|------------------------------------------|
| GET    | `/health`                           | Liveness probe                           |
| GET    | `/api/movies`                       | List movies                              |
| GET    | `/api/movies/:id`                   | Movie detail                             |
| GET    | `/api/movies/:id/showtimes`         | Showtimes for a movie                    |
| GET    | `/api/showtimes/:id/seats`          | Seat map for a showtime (reaps expired) |
| POST   | `/api/holds`                        | Atomically hold a seat                   |
| POST   | `/api/otp/send`                     | Proxy to gateway + dev fallback code     |
| POST   | `/api/otp/verify`                   | Verify the code                          |
| POST   | `/api/payments`                     | Start a payment session                  |
| POST   | `/api/payments/callback`            | Idempotent gateway webhook               |
| GET    | `/api/bookings/:ref`                | Current booking + payment status         |

### Envelope

- Success: plain JSON (arrays/objects).
- Errors: `{ "success": false, "message": "...", "details"?: ... }`.
- `POST /api/holds` returns **201** on success with
  `{ "success": true, "bookingRef", "status": "HELD", "holdExpiresAt", ... }`.

## Architecture

```
src/
├── app.js              express setup, middleware, mounts
├── server.js           listen + graceful shutdown
├── config/env.js       single source of env reading
├── data/memoryStore.js in-memory tables + seed data
├── repositories/       data access (5 files, all marked TODO DATABASE)
├── services/           business logic, talks only to repos
├── controllers/        thin asyncHandlers
├── routes/             one router per resource
├── middleware/         requestLogger, notFound, errorHandler
├── utils/              ApiError, asyncHandler, bookingRef
└── tests/              supertest + node:test
```

Every repository file has a `TODO DATABASE:` comment showing exactly which
SQL will replace each in-memory function.
