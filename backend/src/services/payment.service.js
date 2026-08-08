const { v4: uuid } = require("uuid");
const env = require("../config/env");
const bookingRepo = require("../repositories/booking.repository");
const paymentRepo = require("../repositories/payment.repository");
const seatRepo = require("../repositories/seat.repository");
const ApiError = require("../utils/apiError");

// POST /api/payments
//   Creates a PENDING payment at the gateway and returns the public
//   redirect/checkout URL the frontend can open.
//
//   Body: { bookingRef, amount?, currency?, phone? }
async function startPayment({ bookingRef, phone }) {
  const booking = bookingRepo.findBookingByRef(bookingRef);
  if (!booking) throw ApiError.notFound(`Booking '${bookingRef}' not found`);
  if (booking.status === "CONFIRMED") {
    throw ApiError.conflict("Booking already confirmed");
  }
  if (booking.status === "EXPIRED" || booking.status === "FAILED") {
    throw ApiError.gone(`Booking is ${booking.status}`);
  }

  // If a payment already exists for this booking, reuse it instead of
  // creating a duplicate — gives the user a single checkout URL.
  const existing = paymentRepo.findPaymentByBookingRef(bookingRef);
  if (existing && existing.status === "PENDING") {
    return _buildPaymentResponse(existing);
  }

  const paymentId = `PAY_${uuid().slice(0, 8).toUpperCase()}`;
  const amount = booking.amount + booking.serviceFee;
  const currency = booking.currency;

  // Ask the gateway to open a session. If it is down, we still return a
  // 200 with a fallback URL so the demo flow doesn't break.
  let gatewayUrl = `${env.BACKEND_PUBLIC_URL}/pay/${paymentId}`;
  let gatewayRef = null;
  try {
    const res = await fetch(`${env.GATEWAY_BASE_URL}/charge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentId,
        amount,
        currency,
        bookingRef,
        phone: phone || booking.phone,
        returnUrl: `${env.FRONTEND_ORIGIN}/?booking=${bookingRef}`,
      }),
    });
    if (res.ok) {
      const j = await res.json().catch(() => ({}));
      if (j && j.url) gatewayUrl = j.url;
      if (j && j.gatewayRef) gatewayRef = j.gatewayRef;
    }
  } catch (_e) {
    // gateway offline — keep fallback URL.
  }

  const payment = paymentRepo.createPayment({
    paymentId,
    bookingRef,
    amount,
    currency,
    gateway: "mock",
    status: "PENDING",
    gatewayRef,
  });

  return _buildPaymentResponse(payment, { gatewayUrl });
}

function _buildPaymentResponse(payment, extra = {}) {
  return {
    paymentId: payment.paymentId,
    bookingRef: payment.bookingRef,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    redirectUrl: extra.gatewayUrl || `${env.BACKEND_PUBLIC_URL}/pay/${payment.paymentId}`,
  };
}

// POST /api/payments/callback  (idempotent)
//   Body: { event_id, paymentId, status, gatewayRef? }
//   where status is "SUCCEEDED" or "FAILED"
//   returns { received: true, bookingStatus }
async function handleCallback({ event_id, paymentId, status, gatewayRef }) {
  if (!event_id) throw ApiError.badRequest("event_id is required");
  if (!paymentId) throw ApiError.badRequest("paymentId is required");
  if (!status || !["SUCCEEDED", "FAILED"].includes(status)) {
    throw ApiError.badRequest("status must be SUCCEEDED or FAILED");
  }

  // Idempotency: skip work if we already processed this event.
  if (paymentRepo.hasProcessedEvent(event_id)) {
    const prev = paymentRepo.findPaymentById(paymentId);
    const booking = prev
      ? bookingRepo.findBookingByRef(prev.bookingRef)
      : null;
    return {
      received: true,
      duplicate: true,
      bookingStatus: booking ? booking.status : "UNKNOWN",
    };
  }

  const payment = paymentRepo.findPaymentById(paymentId);
  if (!payment) throw ApiError.notFound(`Payment '${paymentId}' not found`);

  const booking = bookingRepo.findBookingByRef(payment.bookingRef);
  if (!booking) throw ApiError.notFound(`Booking '${payment.bookingRef}' not found`);

  // Mark the event as processed BEFORE we do work so concurrent retries
  // become no-ops even if the work below is mid-flight.
  paymentRepo.markEventProcessed(event_id);

  if (status === "SUCCEEDED") {
    paymentRepo.updatePaymentStatus(paymentId, "SUCCEEDED", gatewayRef);
    bookingRepo.updateBookingStatus(booking.bookingRef, "CONFIRMED");
    seatRepo.markSeatBooked(booking.seatId);
  } else {
    paymentRepo.updatePaymentStatus(paymentId, "FAILED", gatewayRef);
    bookingRepo.updateBookingStatus(booking.bookingRef, "FAILED");
    seatRepo.releaseSeat(booking.seatId);
  }

  return {
    received: true,
    duplicate: false,
    bookingStatus: status === "SUCCEEDED" ? "CONFIRMED" : "FAILED",
  };
}

module.exports = { startPayment, handleCallback };
