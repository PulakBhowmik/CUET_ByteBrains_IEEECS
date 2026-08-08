const env = require("../config/env");
const seatRepo = require("../repositories/seat.repository");
const bookingRepo = require("../repositories/booking.repository");
const ApiError = require("../utils/apiError");

// GET /api/showtimes/:id/seats — reaps expired holds on read.
function listSeatsForShowtime(showtimeId) {
  if (!showtimeId) throw ApiError.badRequest("showtimeId is required");
  return seatRepo.listSeatsByShowtime(showtimeId);
}

// POST /api/holds — atomic seat hold + booking row allocation.
// Body: { showtimeId, seatId, phone }
function holdSeat({ showtimeId, seatId, phone }) {
  if (!showtimeId) throw ApiError.badRequest("showtimeId is required");
  if (!seatId) throw ApiError.badRequest("seatId is required");
  if (!phone || !/^\+?\d{8,15}$/.test(String(phone))) {
    throw ApiError.badRequest("phone must be a valid number (8-15 digits, optional leading +)");
  }

  const bookingRef = bookingRepo.nextBookingRef();

  const result = seatRepo.holdSeat({
    showtimeId,
    seatId,
    heldBy: bookingRef,
    ttlSeconds: env.HOLD_TTL_SECONDS,
  });

  if (!result.ok) {
    if (result.reason === "NOT_FOUND") {
      throw ApiError.notFound(`Seat '${seatId}' not found`);
    }
    if (result.reason === "MISMATCH") {
      throw ApiError.badRequest("Seat does not belong to this showtime");
    }
    // CONFLICT — seat already HELD or BOOKED.
    throw ApiError.conflict(
      `Seat is ${result.seat.status}`,
      { seat: result.seat }
    );
  }

  const seat = result.seat;

  const booking = bookingRepo.createBooking({
    bookingRef,
    showtimeId,
    seatId,
    phone,
    amount: seat.price,
    currency: env.CURRENCY,
    serviceFee: env.SERVICE_FEE,
    status: "PENDING",
  });

  return {
    bookingRef: booking.bookingRef,
    showtimeId: booking.showtimeId,
    seatId: booking.seatId,
    seatNumber: seat.seatNumber,
    status: "HELD",
    holdExpiresAt: result.expiresAt,
  };
}

module.exports = { listSeatsForShowtime, holdSeat };