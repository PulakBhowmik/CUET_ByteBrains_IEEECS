// Booking reference generator. Format BK001, BK002, ...
// State (counter) lives in the booking repository so PostgreSQL sequences can
// drop in later without changing callers.

function formatBookingRef(n) {
  return "BK" + String(n).padStart(3, "0");
}

module.exports = { formatBookingRef };