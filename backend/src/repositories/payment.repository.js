const store = require("../data/memoryStore");

// TODO DATABASE:
//   processedGatewayEvents becomes a table `processed_events(event_id UNIQUE)`
//   and the two helpers become INSERT ... ON CONFLICT DO NOTHING.
//   Payment table mirrors the in-memory shape plus a real TIMESTAMPTZ.

function hasProcessedEvent(eventId) {
  if (!eventId) return false;
  return store.processedGatewayEvents.has(eventId);
}

function markEventProcessed(eventId) {
  if (!eventId) return;
  store.processedGatewayEvents.add(eventId);
}

function createPayment({
  paymentId,
  bookingRef,
  amount,
  currency,
  gateway,
  status = "PENDING",
  gatewayRef,
}) {
  const payment = {
    paymentId,
    bookingRef,
    amount,
    currency,
    gateway,
    status, // PENDING | SUCCEEDED | FAILED | REFUNDED
    gatewayRef: gatewayRef || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  store.payments.push(payment);
  return { ...payment };
}

function findPaymentById(paymentId) {
  return store.payments.find((p) => p.paymentId === paymentId) || null;
}

function findPaymentByBookingRef(bookingRef) {
  return store.payments.find((p) => p.bookingRef === bookingRef) || null;
}

function updatePaymentStatus(paymentId, status, gatewayRef) {
  const p = findPaymentById(paymentId);
  if (!p) return null;
  p.status = status;
  if (gatewayRef) p.gatewayRef = gatewayRef;
  p.updatedAt = new Date().toISOString();
  return { ...p };
}

function listPayments() {
  return store.payments.map((p) => ({ ...p }));
}

module.exports = {
  hasProcessedEvent,
  markEventProcessed,
  createPayment,
  findPaymentById,
  findPaymentByBookingRef,
  updatePaymentStatus,
  listPayments,
};