# Architecture Decisions

Record of architectural choices made for the **CinemaSeat** booking platform. Each ADR states the decision, the context that forced it, and the consequences we accept.

---

## 1. Microservices split

Three services by domain:

- **catalog** — read-mostly reference data (movies, showtimes)
- **booking** — seat holds, reservations, payment-event ledger
- **checkout** — OTP relay, payment queue, webhook ingestion

**Context.** The hackathon brief is "build a system that survives a real third-party gateway", and the natural seams are reference data, transactional booking state, and external money movement.

**Decision.** Each domain gets its own service.

**Consequences.**

- Independent deploys and language choice per service.
- Network calls replace cross-table joins — slower for hot reads, but isolated failure domains.
- Test setup is heavier (one Compose stack instead of one process).

---

## 2. Database-per-service inside one Postgres instance

We keep three logical databases by running **one** Postgres container with three schemas (`catalog`, `booking`, `checkout`) instead of three separate containers.

**Context.** The brief calls for service isolation, but on a developer laptop spinning up three Postgres instances wastes memory and slows `docker compose up`. Schema-level isolation gives the same SQL-level boundaries (`catalog.bookings` is unreachable from booking service code) at a fraction of the cost.

**Decision.** One Postgres, three schemas; one service owns one schema; cross-service data crosses HTTP, never SQL.

**Consequences.**

- Cheaper to run locally.
- A single Postgres failure still takes everything down. Acceptable for the hackathon; for production we'd move to one Postgres per service.
- Migration scripts live in `database/` and are loaded in numeric order.

---

## 3. Nginx as the only public entrypoint

`nginx/nginx.conf` listens on a single host port and routes by path prefix:

- `/api/movies` → `catalog`
- `/api/shows`, `/api/bookings`, `/api/internal` → `booking`
- `/api/checkout` → `checkout`
- `/`, `/index.html`, `/assets/*` → the SPA (static files in production)

**Context.** Service ports must not be exposed to the host because the browser only needs one origin and we want one place to set CORS / auth / rate-limit / TLS.

**Decision.** Nginx is the public face; service ports stay on the internal Docker network.

**Consequences.**

- Adding a new header rule happens in one file.
- The frontend can call `/api/...` with no CORS pre-flight, since the dev server (Vite) and prod server (nginx) both reverse-proxy to the same nginx.

---

## 4. Port 8090, not 80 or 8080

The upstream nginx listens on `8090`.

**Context.** Port 8080 on the developer machine is held by `MTAgentService`, a Trend Micro agent managed via SCM. Binding nginx to `:80` or `:8080` fails with `EADDRINUSE` and disrupts the security agent.

**Decision.** Use `:8090` everywhere (docker-compose, nginx.conf, frontend dev-proxy target, README examples).

**Consequences.**

- All curl examples, browser URLs, and dev-proxy config point at `:8090`.
- Production behind a real load balancer would use `:80` / `:443`; the change is one line in `nginx.conf`.

---

## 5. Docker Compose for local dev and CI

Every service ships a `Dockerfile`; `docker-compose.yml` wires the seven containers (`postgres`, `catalog-service`, `booking-service`, `checkout-service`, `checkout-worker`, `nginx`, `frontend`) onto one bridge network.

**Context.** The hackathon runs locally on Windows + Docker Desktop and inside GitHub Actions. A single Compose file gives both audiences the same topology.

**Decision.** Compose is the source of truth for service dependencies and environment variables.

**Consequences.**

- `docker compose up -d --build` brings the entire platform up.
- Health checks rely on each service's `/health` endpoint hitting Postgres.
- On Windows, `docker compose up` occasionally leaves containers in `Created` state because the bridge network doesn't attach in time. Workaround: `docker compose start` after `up -d`.

---

## 6. REST over HTTP for service-to-service communication

`checkout` calls `booking` over plain HTTP (`POST /internal/bookings/:ref/otp-verified`, `POST /internal/payment-events`).

**Context.** For the hackathon the events are low volume, the failure modes are simple (retry, idempotency key), and a message broker would add a moving part that doesn't pay for itself.

**Decision.** REST + JSON + idempotency tables on both sides (`checkout.webhook_events`, `booking.processed_payment_events`).

**Consequences.**

- Easy to debug with `curl`.
- "At least once" delivery is the contract — exactly what real gateways give us, so the code is honest about retries.
- If volume grows past a few hundred events/second we'd move the work queue to RabbitMQ or Redis Streams.

---

## 7. Mock gateway as a real-world stand-in

The supplied mock gateway at `.gw-probe/server.js` imitates a hostile third-party provider:

- 2–15 s callback delay, jittered
- 10 % payment failure rate, 8 % duplicate-event rate, 2 % charge-error rate
- 10 % OTP-loss rate
- HMAC-SHA256-signed webhooks
- `Idempotency-Key` honoured
- Force headers for deterministic testing: `X-Mock-Force: fail | duplicate | timeout | race`

**Context.** A "happy path" gateway teaches nothing. The whole point of the brief is that the backend survives slow callbacks, lost webhooks, and double deliveries.

**Decision.** Use the mock as the production-like target. Drive every flow against it.

**Consequences.**

- `checkout-service` must forward `X-Mock-Mode` / `X-Mock-Force` from public requests all the way to the gateway call (see ADR 9).
- The booking service must dedupe events by `event_id` (see `processed_payment_events`).
- The frontend can pin deterministic behaviour via the same headers, which is essential for E2E tests.

---

## 8. Vite dev proxy → nginx prod, same-origin in both

The frontend SPA is served from:

- `:5173` (Vite dev server) in development
- `:8090` (nginx, same instance as the API) in production

**Context.** Without a dev proxy, `axios` in the SPA would call `http://localhost:8090/api/...` from `http://localhost:5173` and trip the browser's CORS check on every request. That's brittle and hides real bugs.

**Decision.** `frontend/vite.config.js` proxies `/api` → `http://localhost:8090`. The SPA code in `frontend/src/api.js` always uses the relative path `/api`. In production nginx serves the SPA and proxies `/api/*` itself, so the browser sees one origin in both modes.

**Consequences.**

- One `API` constant (`"/api"`), no environment branching in component code.
- Vite must be restarted if the proxy target changes (rare).
- If we ever split the SPA from the API across domains we'd need CORS headers on nginx and a small change in `api.js`.

---

## 9. Header forwarding for mock-mode across service boundaries

The `X-Mock-Mode` and `X-Mock-Force` headers arrive on `POST /api/checkout/bookings/:ref/pay`. They must:

1. Reach the gateway `/charge` call inside the worker process
2. Reach the gateway `/otp/send` and `/otp/verify` calls inside the HTTP handler
3. Survive the trip through `checkout → booking` for any internal calls

**Decision.**

- `checkout-service/src/server.js` extracts the headers from the public request and forwards them on every outbound `axios` call (`forwardMockHeaders`).
- The values are also written to `payment_jobs.mock_mode` / `mock_force` (migration `database/01-mock-columns.sql`) so the worker, which runs out-of-band, re-attaches them when it calls the gateway.

**Consequences.**

- Devs can pin deterministic behaviour per request without restarting anything.
- The mock gateway stays untouched — it just reads the headers it already knew about.
- If we add more "force" knobs, the schema needs another column and `forwardMockHeaders` needs another line.

---

## 10. Hold TTL = 30 s, swept lazily on read

Seat holds expire after `HOLD_TTL_SECONDS` (default 30) and are cleaned up **lazily** inside `GET /api/shows/:showId/seats`:

```sql
UPDATE booking.show_seats
SET status = 'AVAILABLE', hold_token = NULL, hold_expires_at = NULL, booking_id = NULL
WHERE show_id = $1 AND status = 'HELD' AND hold_expires_at <= NOW();
```

**Context.** Holding a seat is cheap; holding it forever is a denial-of-service vector. A background sweeper would be cleaner but adds another container and another failure mode.

**Decision.** Lazy sweep on every seat read, plus the `UPDATE … WHERE AVAILABLE OR (HELD AND expired)` clause inside the hold endpoint itself.

**Consequences.**

- No sweeper process to maintain.
- A seat whose hold expired but which no one is currently viewing stays `HELD` in the DB until the next viewer comes along. Cosmetic only — the next hold attempt still succeeds.
- The frontend shows a countdown so users don't try to verify a stale OTP.

---

## 11. Payment queue + worker, not direct /charge call

`POST /pay` does **not** call the gateway. It inserts a row into `checkout.payment_jobs` and returns `202 Accepted`. A separate worker process (`services/checkout-service/src/worker.js`) polls the table every 1.5 s with `FOR UPDATE SKIP LOCKED`, calls the gateway, and stores `gateway_payment_id` on success.

**Context.** A direct call would mean: the HTTP response time = the gateway response time (up to 15 s), and a crashed process loses the request. The gateway itself expects to call **us** back, so the worker pattern lines up with reality.

**Decision.** Queue + worker, two processes (`checkout-service` for HTTP, `checkout-worker` for the polling loop), both reading the same schema.

**Consequences.**

- `/pay` returns in milliseconds even when the gateway is slow or down.
- The worker is horizontally scalable (run two containers, both grab different jobs thanks to `SKIP LOCKED`).
- `attempts` column lets us back off and surface stuck jobs in the future.

---

## 12. Idempotency tables on every inbound webhook

`checkout.webhook_events` and `booking.processed_payment_events` are append-only `event_id` PKs. The webhook handler inserts with `ON CONFLICT DO NOTHING`; if the insert returns zero rows we know we have already processed this event and we reply `200` immediately.

**Context.** The mock gateway **deliberately** sends duplicates when `X-Mock-Force: duplicate`. A real gateway will do the same in production under retry pressure. We must not charge twice or confirm twice.

**Decision.** Idempotency is enforced at the DB level, not in application code.

**Consequences.**

- The same `event_id` is safe to receive N times.
- Operators can replay webhooks for debugging without breaking state.
- The `processed_payment_events` table grows forever; a TTL job is a future ADR.

---

## 13. Frontend as a single-page app, polling instead of websockets

`frontend/src/App.jsx` is a React 19 SPA that polls `GET /api/bookings/:ref` every 1.5 s while a booking is in flight.

**Context.** WebSockets add a connection to manage, reconnection logic, and an auth story. The mock gateway's callbacks land within 2–15 s; polling at 1.5 s gives the UI the same responsiveness with one-tenth the moving parts.

**Decision.** Polling until the booking reaches a terminal state (`CONFIRMED` / `PAYMENT_FAILED` / hold expired).

**Consequences.**

- Easy to reason about; one `setInterval` and one cleanup on unmount.
- Slightly more traffic than a websocket. Negligible at hackathon scale.
- If we add real-time seat-map updates from other users, that's the moment to introduce websockets.

---

## 14. Two-stage Docker build for the frontend

`frontend/Dockerfile` is `node:20-alpine` → `nginx:alpine`. Build artefacts (`dist/`) are copied into the runtime image; node is not.

**Context.** Shipping a Node image in production is a 200 MB mistake we don't need to make — nginx serves the static SPA.

**Decision.** Build in node, ship in nginx. `frontend/nginx.conf` adds SPA fallback (`try_files $uri $uri/ /index.html`), gzip, and asset caching.

**Consequences.**

- Production image is ~40 MB instead of ~250 MB.
- The dev workflow (`npm run dev` with Vite HMR) is untouched — only the prod path goes through Docker.

---

## 15. (Future) CI and observability

`.github/workflows/` is scaffolded but not wired to a runner. Logging is plain `console.log` to container stdout (`docker compose logs`).

**Decision.** Defer. The hackathon is judged on working flows, not dashboards. Logging to stdout keeps `docker compose logs` useful for now.

**Consequences.**

- Once a runner is attached, `docker compose up --build` will run on every push.
- Structured logging and tracing are the next observability layer, scheduled for after the hackathon.