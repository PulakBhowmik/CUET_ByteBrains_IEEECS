const bookingRepo = require("../repositories/booking.repository");
const paymentRepo = require("../repositories/payment.repository");
const seatRepo = require("../repositories/seat.repository");
const showtimeRepo = require("../repositories/showtime.repository");
const ApiError = require("../utils/apiError");

// GET /api/bookings/:ref
function getBookingStatus(ref) {
  const booking = bookingRepo.findBookingByRef(ref);
  if (!booking) throw ApiError.notFound(`Booking '${ref}' not found`);

  const payment = paymentRepo.findPaymentByBookingRef(ref);
  const seat = seatRepo.findSeatById(booking.seatId);
  const showtime = showtimeRepo.findShowtimeById(booking.showtimeId);

  // If the seat hold has expired but the booking is still PENDING, the
  // booking is effectively EXPIRED — surface that to the caller.
  let status = booking.status;
  if (
    status === "PENDING" &&
    seat &&
    seat.status === "AVAILABLE" &&
    seat.holdExpiresAt == null
  ) {
    status = "EXPIRED";
  }

  return {
    bookingRef: booking.bookingRef,
    showtimeId: booking.showtimeId,
    seatId: booking.seatId,
    seatNumber: seat ? seat.seatNumber : null,
    status,
    amount: booking.amount,
    serviceFee: booking.serviceFee,
    currency: booking.currency,
    paymentStatus: payment ? payment.status : null,
    paymentId: payment ? payment.paymentId : null,
    showtime: showtime
      ? {
          id: showtime.id,
          movieId: showtime.movieId,
          date: showtime.date,
          time: showtime.time,
          format: showtime.format,
          language: showtime.language,
          screenLabel: showtime.screenLabel,
        }
      : null,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

module.exports = { getBookingStatus };
