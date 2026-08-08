# DECISIONS — CinemaSeat

Architecture and design choices, with the reasoning that locked them in.
This document is read by reviewers during the IEEE CS Hackathon judging.

## 1. Concurrency model — atomic UPDATE, no read-then-write

**Decision:** A seat hold is a single SQL `UPDATE ... WHERE ... RETURNING`
on the `seat_status` table. We never `SELECT` then `UPDATE`.

**Why:**

- A read-then-write (`SELECT` to check, then `UPDATE` if free) has a TOCTOU
  race: two concurrent buyers can both see `AVAILABLE`, both insert a hold,
  and we end up with **two bookings for one seat**. This is the canonical
  oversell bug.
- An atomic `UPDATE` that requires `status='AVAILABLE' OR (status='HELD'
  AND hold_expires_at<NOW())` in the `WHERE` clause lets PostgreSQL's
  row-level lock arbitrate for us. The first writer wins, every other
  concurrent writer sees `rowCount=0` and we return `409 seat_unavailable`.
- Stale holds (`HELD` rows past their `hold_expires_at`) are treated as
  free, so a user whose tab crashed does not permanently lock a seat.

**Trade-off:** We trade a tiny amount of write amplification (every retry
re-evaluates the predicate) for absolute correctness under contention.

## 2. Hold expiry — in-process background worker

**Decision:** A single `backend/src/worker.js` runs every 30 seconds inside
the backend container. It does two things:

- `releaseExpiredHolds()` — flips expired `HELD` rows back to `AVAILABLE`.
- `cancelAbandonedPayments()` — cancels bookings whose payment intent has
  been `PENDING` for more than `PAYMENT_TIMEOUT_MS` (5 min), marks the
  payment `FAILED`, and frees the seat.

**Why not pg_cron / an external scheduler?**

- The hackathon has one container that runs the API. Adding another
  container or cron extension would force the reviewer to learn a second
  scheduler. A `setInterval` inside the same Node process is the minimum
  moving part that still satisfies the requirement.
- The worker is opt-out (`WORKER_DISABLED=1`) and opt-tunable
  (`WORKER_INTERVAL_MS`), so behaviour can be demonstrated live.

**Trade-off:** Worker dies with the container. We accept this for the demo;
in production we'd run it as a sidecar or use Postgres LISTEN/NOTIFY.

## 3. Webhook integrity — HMAC-SHA256 signature verification

**Decision:** The mock payment gateway signs every webhook payload with
`GATEWAY_SECRET` (HMAC-SHA256). `POST /webhooks/payment` recomputes the
signature on the raw body and rejects on mismatch with `401 invalid_sig`.

**Why:**

- Webhook endpoints are public URLs. Without a signature check, anyone can
  POST `{status: "SUCCESS"}` and mint free bookings.
- HMAC-SHA256 with a shared secret is the industry default (Stripe,
  Razorpay, bKash). Implementing it in the demo proves we understand the
  pattern rather than just trusting an `isTrusted` flag.

**Trade-off:** Shared secret is fine for a single gateway integration; for
multi-tenant we would rotate per-tenant keys.

## 4. Payment idempotency — idempotency_key column

**Decision:** `POST /api/payment/charge` requires an `idempotency_key`
(`<booking_ref>:<method>` by default). If a second call arrives with the
same key, the previous response is returned unchanged. The webhook handler
also records processed webhook IDs in a small dedup table.

**Why:**

- Networks drop and retry. Without idempotency, the same charge could be
  initiated twice, leaving the seat sold while the user sees a "failed"
  error.
- With idempotency, the frontend (and gateway) can safely retry without
  us inventing a new payment.

**Trade-off:** We must persist the key on the first attempt; this is one
extra round-trip per payment but it's strictly cheaper than a duplicate
charge.

## 5. Schema — `seat_status` separated from `seats`

**Decision:** Two tables, `seats` (static layout: row/number/category/price)
and `seat_status` (mutable: status, held_by, hold_expires_at, sold_at).

**Why:**

- The static layout of a theatre never changes; the dynamic status does
  every second. Keeping them in one table would force a row UPDATE to
  rewrite immutable layout columns and inflate WAL.
- It also makes the concurrency-critical table (`seat_status`) tiny,
  which keeps the row lock surface area small.

## 6. Single-container deployment

**Decision:** `docker compose up` starts Postgres, the backend (with its
in-process worker), and the mock gateway. The frontend is served by the
same Express process via `express.static`.

**Why:**

- Reviewers can run the demo with one command.
- A single origin means the frontend's `fetch` calls are same-origin; no
  CORS gymnastics.
- The worker running in the same process is acceptable here because we
  have exactly one backend container.

**Trade-off:** Cannot horizontally scale the API without also wiring
external scheduling. Acceptable for a hackathon.

## 7. Frontend ↔ backend decoupling via `apiService.js`

**Decision:** All backend access in the frontend goes through
`frontend/js/apiService.js`. `app.js` never calls `fetch` directly. The
service module exposes both the real-backend methods and a mock fallback
controlled by `USE_MOCK_API` in `config.js`.

**Why:**

- The frontend can be developed offline (mock on, backend off).
- Field-shape differences between SQL columns and UI labels are normalised
  inside the service (`seat.row` + `seat.seatNumber` instead of raw SQL,
  `startTime` as ISO 8601 instead of a Postgres timestamp, etc.).
- Swapping in a different transport (WebSocket, gRPC, etc.) later only
  touches one file.

## 8. Anonymous user identity

**Decision:** No login flow. The frontend mints `anon_<8 hex>` on first
visit, persists it in `localStorage`, and sends it as `userId` with every
hold request. OTP endpoints are still exposed for future expansion but are
not on the critical path.

**Why:**

- The hackathon brief is about the **concurrency story**, not auth.
- Anonymous identity is enough to attribute a hold and prove that the
  system survives one tab racing another.

## Open questions / future work

- Replace shared-secret HMAC with per-tenant keys.
- Move the worker out of the request process and into a separate
  `cinemaseat-worker` service that can scale independently.
- Add a `pg_notify` trigger so the worker reacts in milliseconds instead
  of polling every 30 s.
- Add a refund endpoint (`POST /api/bookings/:ref/refund`) that reopens
  the seat and reverses the payment row.
- Add rate-limiting on `/api/payment/charge` (per-IP and per-user).