const asyncHandler = require("../utils/asyncHandler");
const paymentService = require("../services/payment.service");

const startPayment = asyncHandler(async (req, res) => {
  const result = await paymentService.startPayment({
    bookingRef: req.body.bookingRef,
    phone: req.body.phone,
  });
  res.status(201).json(result);
});

const handleCallback = asyncHandler(async (req, res) => {
  const result = await paymentService.handleCallback({
    event_id: req.body.event_id || req.body.eventId,
    paymentId: req.body.paymentId,
    status: req.body.status,
    gatewayRef: req.body.gatewayRef,
  });
  res.json(result);
});

module.exports = { startPayment, handleCallback };
