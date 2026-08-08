const asyncHandler = require("../utils/asyncHandler");
const bookingService = require("../services/booking.service");

const getBooking = asyncHandler(async (req, res) => {
  res.json(bookingService.getBookingStatus(req.params.ref));
});

module.exports = { getBooking };
