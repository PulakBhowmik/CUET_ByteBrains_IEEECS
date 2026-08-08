const store = require("../data/memoryStore");
const { formatBookingRef } = require("../utils/bookingRef");

// TODO DATABASE:
//   nextBookingRef() becomes a Postgres SEQUENCE or row-counter row.
//   listAllBookings, findByRef, updateStatus become SQL.
//   "HELD" + TTL still done by the seat repo transaction; the booking row
//   is created in the same transaction.

// Allocates the next booking reference like "BK0001".  The counter lives in
// the shared in-memory state so it survives HMR / module reloads but resets
// on a full server restart (acceptable for the demo).
function nextBookingRef() {
  store.state.bookingCounter += 1;
  return formatBookingRef(store.state.bookingCounter);
}

function createBooking({
  bookingRef,
  showtimeId,
  seatId,
  phone,
  amount,
  currency,
  serviceFee,
  status = "PENDING",
}) {
  const booking = {
    bookingRef,
    showtimeId,
    seatId,
    phone,
    amount,
    currency,
    serviceFee,
    status, // PENDING | CONFIRMED | FAILED | EXPIRED
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  store.bookings.push(booking);
  return { ...booking };
}

function findBookingByRef(ref) {
  return store.bookings.find((b) => b.bookingRef === ref) || null;
}

function findBookingsByPhone(phone) {
  return store.bookings.filter((b) => b.phone === phone);
}

function findBookingBySeat(showtimeId, seatId) {
  return (
    store.bookings.find(
      (b) => b.showtimeId === showtimeId && b.seatId === seatId
    ) || null
  );
}

function updateBookingStatus(ref, status) {
  const b = findBookingByRef(ref);
  if (!b) return null;
  b.status = status;
  b.updatedAt = new Date().toISOString();
  return { ...b };
}

function listBookings() {
  return store.bookings.map((b) => ({ ...b }));
}

module.exports = {
  nextBookingRef,
  createBooking,
  findBookingByRef,
  findBookingsByPhone,
  findBookingBySeat,
  updateBookingStatus,
  listBookings,
};