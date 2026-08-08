const test = require("node:test");
const assert = require("node:assert/strict");
const { request, app } = require("./_helpers");

async function pickSeat() {
  const movies = await request(app).get("/api/movies");
  const first = movies.body[0];
  const showtimes = await request(app).get(`/api/movies/${first.id}/showtimes`);
  const st = showtimes.body[0];
  const seats = await request(app).get(`/api/showtimes/${st.id}/seats`);
  const available = seats.body.find(s => s.status === "AVAILABLE");
  return {
    movieId: first.id,
    showtimeId: st.id,
    seatId: available.id,
    seatNumber: available.seatNumber,
  };
}

test("POST /api/holds returns 201 with HELD status and a bookingRef", async () => {
  const pick = await pickSeat();
  const res = await request(app)
    .post("/api/holds")
    .send({ showtimeId: pick.showtimeId, seatId: pick.seatId, phone: "+8801712345678" });

  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.ok(/^BK\d+$/.test(res.body.bookingRef));
  assert.equal(res.body.status, "HELD");
  assert.equal(res.body.showtimeId, pick.showtimeId);
  assert.equal(res.body.seatId, pick.seatId);
  assert.equal(res.body.seatNumber, pick.seatNumber);
  assert.ok(typeof res.body.holdExpiresAt === "string");
});

test("POST /api/holds second time on same seat returns 409", async () => {
  const pick = await pickSeat();
  // First hold succeeds.
  const r1 = await request(app)
    .post("/api/holds")
    .send({ showtimeId: pick.showtimeId, seatId: pick.seatId, phone: "+8801712345679" });
  assert.equal(r1.status, 201);

  // Second hold on the same seat must conflict.
  const r2 = await request(app)
    .post("/api/holds")
    .send({ showtimeId: pick.showtimeId, seatId: pick.seatId, phone: "+8801712345679" });
  assert.equal(r2.status, 409);
  assert.equal(r2.body.success, false);
  assert.ok(/HELD|BOOKED/.test(r2.body.message));
});

test("POST /api/holds rejects bad phone with 400", async () => {
  const pick = await pickSeat();
  const res = await request(app)
    .post("/api/holds")
    .send({ showtimeId: pick.showtimeId, seatId: pick.seatId, phone: "abc" });
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});

test("POST /api/holds rejects missing fields with 400", async () => {
  const res = await request(app).post("/api/holds").send({});
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});

test("GET /api/bookings/:ref returns status for a held seat", async () => {
  const pick = await pickSeat();
  const hold = await request(app)
    .post("/api/holds")
    .send({ showtimeId: pick.showtimeId, seatId: pick.seatId, phone: "+8801700000001" });
  assert.equal(hold.status, 201);

  const res = await request(app).get(`/api/bookings/${hold.body.bookingRef}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.bookingRef, hold.body.bookingRef);
  assert.equal(res.body.status, "PENDING"); // not yet paid
  assert.equal(res.body.paymentStatus, null);
});

test("payment callback idempotency — same event_id twice", async () => {
  const pick = await pickSeat();
  const hold = await request(app)
    .post("/api/holds")
    .send({ showtimeId: pick.showtimeId, seatId: pick.seatId, phone: "+8801700000002" });
  assert.equal(hold.status, 201);

  const pay = await request(app)
    .post("/api/payments")
    .send({ bookingRef: hold.body.bookingRef });
  assert.equal(pay.status, 201);
  assert.equal(pay.body.status, "PENDING");

  const eventId = "evt_test_1";
  const cb1 = await request(app)
    .post("/api/payments/callback")
    .send({ event_id: eventId, paymentId: pay.body.paymentId, status: "SUCCEEDED" });
  assert.equal(cb1.status, 200);
  assert.equal(cb1.body.received, true);
  assert.equal(cb1.body.duplicate, false);
  assert.equal(cb1.body.bookingStatus, "CONFIRMED");

  const cb2 = await request(app)
    .post("/api/payments/callback")
    .send({ event_id: eventId, paymentId: pay.body.paymentId, status: "SUCCEEDED" });
  assert.equal(cb2.status, 200);
  assert.equal(cb2.body.duplicate, true);
  assert.equal(cb2.body.bookingStatus, "CONFIRMED");

  // Booking status endpoint reflects the confirmation.
  const status = await request(app).get(`/api/bookings/${hold.body.bookingRef}`);
  assert.equal(status.body.status, "CONFIRMED");
});
