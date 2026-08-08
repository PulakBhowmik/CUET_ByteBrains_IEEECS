// =============================================================================
// worker.js — background maintenance jobs for the CinemaSeat backend.
// =============================================================================
// Runs inside the same Node process as server.js when started via `npm start`.
// It can also be run standalone with `node src/worker.js` if you want to
// scale workers horizontally (but the default docker-compose runs both
// together for the hackathon demo).
//
// Responsibilities (run on a single setInterval):
//   1. Release expired seat holds (status HELD with hold_expires_at < NOW)
//      back to AVAILABLE so they can be picked by someone else.
//   2. Cancel bookings whose payment stayed PENDING past the timeout window
//      and release any held seat associated with them. Prevents orphaned
//      holds when the gateway never sends a callback.
// =============================================================================

const db = require("./db");

// Tunables via env so the demo is easy to tweak without code changes.
const CLEANUP_INTERVAL_MS = parseInt(
  process.env.WORKER_INTERVAL_MS || "30000",
  10
);
const PAYMENT_TIMEOUT_MS = parseInt(
  process.env.PAYMENT_TIMEOUT_MS || String(5 * 60 * 1000), // 5 minutes
  10
);

async function releaseExpiredHolds() {
  // Single SQL round-trip — atomically flips expired HELD rows back to
  // AVAILABLE. RETURNING gives us the seat ids so we can log them.
  const result = await db.query(
    `UPDATE seat_status
        SET status = 'AVAILABLE',
            held_by = NULL,
            held_at = NULL,
            hold_expires_at = NULL,
            updated_at = NOW()
      WHERE status = 'HELD'
        AND hold_expires_at IS NOT NULL
        AND hold_expires_at < NOW()
      RETURNING seat_id`,
  );

  if (result.rows.length > 0) {
    console.log(
      `[worker] released ${result.rows.length} expired hold(s): ` +
        result.rows.map((r) => r.seat_id).join(", "),
    );
  }
  return result.rows.length;
}

async function cancelAbandonedPayments() {
  // Any booking that is still PENDING with an UNPAID payment after the
  // gateway timeout window is considered abandoned. Mark the booking
  // CANCELLED, the payment FAILED, and free the seat hold if any.
  const cutoff = new Date(Date.now() - PAYMENT_TIMEOUT_MS);

  const bookingsRes = await db.query(
    `SELECT b.booking_ref, b.seat_id
       FROM bookings b
       LEFT JOIN payments p ON p.booking_ref = b.booking_ref
      WHERE b.status = 'PENDING'
        AND b.payment_status = 'UNPAID'
        AND b.created_at < $1
        AND (p.status IS NULL OR p.status = 'PENDING')`,
    [cutoff],
  );

  if (bookingsRes.rows.length === 0) return 0;

  for (const row of bookingsRes.rows) {
    await db.query(
      `UPDATE bookings
          SET status = 'CANCELLED', payment_status = 'FAILED'
        WHERE booking_ref = $1`,
      [row.booking_ref],
    );
    await db.query(
      `UPDATE payments
          SET status = 'FAILED', updated_at = NOW()
        WHERE booking_ref = $1 AND status = 'PENDING'`,
      [row.booking_ref],
    );
    await db.query(
      `UPDATE seat_status
          SET status = 'AVAILABLE',
              held_by = NULL,
              held_at = NULL,
              hold_expires_at = NULL,
              updated_at = NOW()
        WHERE seat_id = $1 AND status = 'HELD'`,
      [row.seat_id],
    );
  }

  console.log(
    `[worker] cancelled ${bookingsRes.rows.length} abandoned booking(s)`,
  );
  return bookingsRes.rows.length;
}

async function tick() {
  try {
    await releaseExpiredHolds();
  } catch (err) {
    console.error("[worker] releaseExpiredHolds failed:", describeError(err));
  }
  try {
    await cancelAbandonedPayments();
  } catch (err) {
    console.error("[worker] cancelAbandonedPayments failed:", describeError(err));
  }
}

// pg AggregateError (ECONNREFUSED, DNS failure, ...) has an empty top-level
// `.message` and buries the real cause in `.errors[]`. This helper surfaces
// the useful fields regardless of the shape of the rejection.
function describeError(err) {
  if (!err) return String(err);
  if (typeof err === "string") return err;
  const parts = [];
  if (err.code) parts.push("code=" + err.code);
  if (err.message) parts.push("message=" + err.message);
  if (Array.isArray(err.errors) && err.errors.length) {
    parts.push(
      "causes=[" +
        err.errors
          .map((e) => (e && e.message) || String(e))
          .join("; ") +
        "]",
    );
  }
  if (err.stack) parts.push("stack=" + err.stack.split("\n")[0]);
  return parts.length ? parts.join(" ") : String(err);
}

function start() {
  console.log(
    `[worker] started; cleanup every ${CLEANUP_INTERVAL_MS}ms, ` +
      `payment timeout ${PAYMENT_TIMEOUT_MS}ms`,
  );
  // Fire once on boot so a freshly-restarted container immediately cleans
  // up any holds that expired while it was down.
  tick();
  setInterval(tick, CLEANUP_INTERVAL_MS);
}

module.exports = { start, tick };

// If invoked directly (e.g. `node worker.js`), run forever.
if (require.main === module) {
  start();
}
