const store = require("../data/memoryStore");

// Internal helper: turn a store row into the public-facing shape.
// The frontend contract never includes `heldBy`.
function toPublic(seat) {
  if (!seat) return null;
  return {
    id: seat.id,
    showtimeId: seat.showtimeId,
    row: seat.row,
    number: seat.number,
    seatNumber: seat.seatNumber,
    price: seat.price,
    status: seat.status,
    holdExpiresAt: seat.holdExpiresAt,
  };
}

// Reap HELD seats whose hold window has passed.
// This is called on every read of seats so expiration works without a
// background job (good enough for the in-memory layer; PG will use a cron).
function reapExpiredHolds() {
  const now = Date.now();
  for (const seat of store.seats) {
    if (
      seat.status === "HELD" &&
      seat.holdExpiresAt &&
      new Date(seat.holdExpiresAt).getTime() <= now
    ) {
      seat.status = "AVAILABLE";
      seat.holdExpiresAt = null;
      seat.heldBy = null;
    }
  }
}

// TODO DATABASE: replace with
//   SELECT ... FROM showtime_seats
//   WHERE showtime_id = $1
//   ORDER BY row, number;
function listSeatsByShowtime(showtimeId) {
  reapExpiredHolds();
  return store.seats
    .filter((s) => s.showtimeId === showtimeId)
    .map(toPublic);
}

// TODO DATABASE: replace with
//   SELECT ... FROM showtime_seats WHERE id = $1 FOR UPDATE;
//   (run inside a transaction inside holdSeat below)
function findSeatById(seatId) {
  reapExpiredHolds();
  const seat = store.seats.find((s) => s.id === seatId);
  return seat ? { ...seat } : null;
}

// Internal-only (returns the mutatable reference; callers must not leak it).
function _findSeatRef(seatId) {
  return store.seats.find((s) => s.id === seatId) || null;
}

// Atomically: if seat is AVAILABLE, mark it HELD and return the new state.
// If HELD or BOOKED, return { conflict: true }.
// Caller (service) decides whether to throw 409.
//
// TODO DATABASE: replace the body with a transaction
//   BEGIN;
//   SELECT ... FROM showtime_seats WHERE id = $1 FOR UPDATE;
//   -- if status = 'AVAILABLE' AND hold_expires_at IS NULL OR hold_expires_at < now()
//      UPDATE showtime_seats SET status = 'HELD', held_by = $2, hold_expires_at = $3 WHERE id = $1;
//      INSERT INTO bookings (...);
//   COMMIT;
function holdSeat({ showtimeId, seatId, heldBy, ttlSeconds }) {
  // Reap first so we never serve an already-expired hold.
  reapExpiredHolds();

  const seat = _findSeatRef(seatId);
  if (!seat) return { ok: false, reason: "NOT_FOUND" };
  if (seat.showtimeId !== showtimeId) return { ok: false, reason: "MISMATCH" };
  if (seat.status === "HELD" || seat.status === "BOOKED") {
    return { ok: false, reason: "CONFLICT", seat: toPublic(seat) };
  }

  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  seat.status = "HELD";
  seat.heldBy = heldBy;
  seat.holdExpiresAt = expiresAt;
  return { ok: true, seat: toPublic(seat), expiresAt };
}

// Used when a hold expires or is released for an unrelated reason.
function releaseSeat(seatId) {
  const seat = _findSeatRef(seatId);
  if (!seat) return null;
  if (seat.status === "HELD") {
    seat.status = "AVAILABLE";
    seat.holdExpiresAt = null;
    seat.heldBy = null;
  }
  return toPublic(seat);
}

// Used when payment succeeds.
function markSeatBooked(seatId) {
  const seat = _findSeatRef(seatId);
  if (!seat) return null;
  seat.status = "BOOKED";
  seat.holdExpiresAt = null;
  seat.heldBy = null;
  return toPublic(seat);
}

// Lookup by booking → seat (used by callback to find the seat without a
// foreign index right now).
function findSeatByShowtimeAndSeatId(showtimeId, seatId) {
  return findSeatById(seatId);
}

module.exports = {
  listSeatsByShowtime,
  findSeatById,
  holdSeat,
  releaseSeat,
  markSeatBooked,
  findSeatByShowtimeAndSeatId,
  reapExpiredHolds, // exposed for tests
};