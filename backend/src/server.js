// =============================================================================
// server.js — CinemaSeat backend (Express + PostgreSQL)
// =============================================================================
// Implements the API + the gateway-mock webhook used by the demo. The
// companion file worker.js is started from here so a single container
// hosts both the HTTP layer and the periodic cleanup jobs.
//
// All /api routes are mounted BEFORE the static file middleware so that
// /api/* always wins over frontend assets of the same name.
// =============================================================================

const express = require("express");
const cors = require("cors");
const path = require("path");
const crypto = require("crypto");
const db = require("./db");
const worker = require("./worker");

const app = express();
const PORT = process.env.PORT || 3000;
const HOLD_TTL_SECONDS = parseInt(process.env.HOLD_TTL_SECONDS || "300", 10);
const GATEWAY_SECRET = process.env.GATEWAY_SECRET || "z2p-2026-secret";

// ----- Middleware ------------------------------------------------------------
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(cors());

// ----- Validation helpers ----------------------------------------------------
const PHONE_RE = /^\+?[0-9]{8,15}$/;
const BOOKING_REF_RE = /^bk_[A-Za-z0-9_]+$/;

function isValidPhone(p) {
  return typeof p === "string" && PHONE_RE.test(p);
}

function badRequest(res, message) {
  return res.status(400).json({ error: "bad_request", message });
}

// ----- Response-shape adapters ----------------------------------------------
// The frontend (app.js) was originally written against a mock layer that
// returned rich display fields (poster URL, duration, startTime, ...).
// The SQL schema is intentionally lean (poster_url, duration_minutes, ...)
// so the adapter layer keeps both worlds happy without leaking SQL column
// names into the UI.

function adaptMovie(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    genre: row.genre,
    duration: row.duration_minutes,
    rating: row.rating != null ? Number(row.rating) : null,
    poster: row.poster_url,
    banner: row.banner_url,
    releaseDate: row.release_date,
    createdAt: row.created_at,
  };
}

function adaptShowtime(row) {
  // Combine show_date + show_time into a single ISO-ish string so the
  // frontend new Date(showtime.startTime) parser works.
  const startTime =
    row.show_date && row.show_time
      ? new Date(String(row.show_date) + "T" + String(row.show_time) + "Z").toISOString()
      : null;
  return {
    id: row.id,
    movieId: row.movie_id,
    theatreId: row.theatre_id,
    movieTitle: row.movie_title,
    theatreName: row.theatre_name,
    location: row.location,
    date: row.show_date,
    time: row.show_time,
    startTime: startTime,
    price: row.price != null ? Number(row.price) : null,
  };
}

function adaptSeat(row) {
  return {
    id: row.seat_id,
    row: row.row_number,
    number: row.seat_number,
    seatNumber: String(row.row_number) + String(row.seat_number),
    category: row.category,
    status: row.status,
    holdExpiresAt: row.hold_expires_at,
  };
}

function adaptBooking(row) {
  return {
    bookingRef: row.booking_ref,
    status: row.status,
    paymentStatus: row.payment_status,
    phone: row.phone,
    showtimeId: row.showtime_id,
    seatId: row.row_number + String(row.seat_number),
    seatNumber: String(row.row_number) + String(row.seat_number),
    movieTitle: row.movie_title,
    theatreName: row.theatre_name,
    location: null,
    date: row.show_date,
    time: row.show_time,
    startTime:
      row.show_date && row.show_time
        ? new Date(String(row.show_date) + "T" + String(row.show_time) + "Z").toISOString()
        : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// =============================================================================
// HEALTH CHECK
// =============================================================================
app.get("/health", async (_req, res) => {
  try {
    await db.query("SELECT 1");
    res.status(200).json({ status: "ok", db: "up" });
  } catch {
    res.status(200).json({ status: "ok", db: "down" });
  }
});

// =============================================================================
// MOVIES
// =============================================================================
app.get("/api/movies", async (_req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM movies ORDER BY release_date DESC NULLS LAST"
    );
    res.json(result.rows.map(adaptMovie));
  } catch (err) {
    console.error("/api/movies", err);
    res.status(500).json({ error: "internal_error" });
  }
});

app.get("/api/movies/:id", async (req, res) => {
  try {
    const result = await db.query("SELECT * FROM movies WHERE id = $1", [
      req.params.id,
    ]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "not_found" });
    }
    res.json(adaptMovie(result.rows[0]));
  } catch (err) {
    console.error("/api/movies/:id", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// =============================================================================
// SHOWTIMES
// =============================================================================
app.get("/api/showtimes", async (req, res) => {
  try {
    const { movieId, theatreId, date } = req.query;
    const filters = [];
    const params = [];
    if (movieId) {
      params.push(movieId);
      filters.push("s.movie_id = $" + params.length);
    }
    if (theatreId) {
      params.push(theatreId);
      filters.push("s.theatre_id = $" + params.length);
    }
    if (date) {
      params.push(date);
      filters.push("s.show_date = $" + params.length);
    }
    const where = filters.length ? "WHERE " + filters.join(" AND ") : "";
    const result = await db.query(
      "SELECT s.*, m.title as movie_title, t.name as theatre_name " +
        "FROM showtimes s " +
        "JOIN movies   m ON s.movie_id   = m.id " +
        "JOIN theatres t ON s.theatre_id = t.id " +
        where + " " +
        "ORDER BY s.show_date, s.show_time",
      params
    );
    res.json(result.rows.map(adaptShowtime));
  } catch (err) {
    console.error("/api/showtimes", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// =============================================================================
// SEATS FOR A SHOWTIME
// =============================================================================
app.get("/api/showtimes/:id/seats", async (req, res) => {
  try {
    const result = await db.query(
      "SELECT s.id AS seat_id, s.row_number, s.seat_number, s.category, " +
        "       ss.status, ss.hold_expires_at " +
        "FROM seats s " +
        "JOIN seat_status ss ON ss.seat_id = s.id " +
        "WHERE s.showtime_id = $1 " +
        "ORDER BY s.row_number, s.seat_number",
      [req.params.id]
    );
    res.json(result.rows.map(adaptSeat));
  } catch (err) {
    console.error("/api/showtimes/:id/seats", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// =============================================================================
// HOLD A SEAT  (the critical race-condition path)
// =============================================================================
app.post("/api/seats/hold", async (req, res) => {
  const { seatId, userId, phone } = req.body || {};

  if (!seatId || !userId) {
    return badRequest(res, "seatId and userId are required");
  }
  if (!isValidPhone(phone)) {
    return badRequest(res, "phone must be 8-15 digits, optional leading +");
  }

  try {
    // Atomic claim: only succeed if the seat is currently AVAILABLE, OR if
    // it is HELD but the hold has already expired (stale row). The
    // RETURNING clause lets us detect losers cleanly via rowCount.
    const claim = await db.query(
      "UPDATE seat_status " +
        "SET status          = 'HELD', " +
        "    held_by         = $2, " +
        "    held_at         = NOW(), " +
        "    hold_expires_at = NOW() + ($3 || ' seconds')::interval, " +
        "    updated_at      = NOW() " +
        "WHERE seat_id = $1 " +
        "  AND ( status = 'AVAILABLE' " +
        "     OR (status = 'HELD' AND hold_expires_at < NOW()) ) " +
        "RETURNING seat_id, hold_expires_at",
      [seatId, userId, String(HOLD_TTL_SECONDS)]
    );

    if (claim.rowCount === 0) {
      return res
        .status(409)
        .json({ error: "seat_unavailable", message: "Seat is held or sold" });
    }

    const bookingRef =
      "bk_" + crypto.randomBytes(6).toString("hex");

    await db.query(
      "INSERT INTO bookings " +
        "(booking_ref, seat_id, user_id, phone, status, payment_status) " +
        "VALUES ($1, $2, $3, $4, 'PENDING', 'UNPAID')",
      [bookingRef, seatId, userId, phone]
    );

    res.json({
      bookingRef: bookingRef,
      booking_ref: bookingRef,
      seatId: seatId,
      expiresAt: claim.rows[0].hold_expires_at,
      ttlSeconds: HOLD_TTL_SECONDS,
    });
  } catch (err) {
    console.error("/api/seats/hold", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// =============================================================================
// PAYMENT — initiate (mock gateway)
// =============================================================================
app.post("/api/payment/charge", async (req, res) => {
  const { booking_ref, bookingRef, method, phone, idempotency_key, idempotencyKey } = req.body || {};
  const ref = booking_ref || bookingRef;
  const idem = idempotency_key || idempotencyKey;

  if (!ref || !BOOKING_REF_RE.test(ref)) {
    return badRequest(res, "booking_ref is required and must match bk_[A-Za-z0-9_]+");
  }
  if (!isValidPhone(phone)) {
    return badRequest(res, "phone must be 8-15 digits, optional leading +");
  }
  if (!idem || typeof idem !== "string") {
    return badRequest(res, "idempotency_key is required");
  }

  try {
    // Idempotency: same key + same booking → same payment_id
    const existing = await db.query(
      "SELECT payment_id, status FROM payments " +
        "WHERE booking_ref = $1 AND idempotency_key = $2",
      [ref, idem]
    );
    if (existing.rows.length > 0) {
      const p = existing.rows[0];
      return res.json({
        paymentId: p.payment_id,
        payment_id: p.payment_id,
        status: p.status,
        gatewayUrl: "/mock-gateway.html?payment_id=" + p.payment_id,
        gateway_url: "/mock-gateway.html?payment_id=" + p.payment_id,
        replayed: true,
      });
    }

    const bookingRes = await db.query(
      "SELECT seat_id, status FROM bookings WHERE booking_ref = $1",
      [ref]
    );
    if (bookingRes.rows.length === 0) {
      return res.status(404).json({ error: "booking_not_found" });
    }
    const booking = bookingRes.rows[0];
    if (booking.status !== "PENDING") {
      return res
        .status(409)
        .json({ error: "booking_not_pending", message: "booking is " + booking.status });
    }

    const paymentId = "pay_" + crypto.randomBytes(6).toString("hex");
    await db.query(
      "INSERT INTO payments (payment_id, booking_ref, method, phone, status, idempotency_key) " +
        "VALUES ($1, $2, $3, $4, 'PENDING', $5)",
      [paymentId, ref, method || "bkash", phone, idem]
    );

    res.json({
      paymentId: paymentId,
      payment_id: paymentId,
      status: "PENDING",
      gatewayUrl: "/mock-gateway.html?payment_id=" + paymentId,
      gateway_url: "/mock-gateway.html?payment_id=" + paymentId,
    });
  } catch (err) {
    console.error("/api/payment/charge", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// =============================================================================
// PAYMENT — webhook (called by the mock gateway page in the browser)
// =============================================================================
//
// The gateway must sign the body with HMAC-SHA256(secret, payment_id:status).
// We compute the expected signature and compare with timingSafeEqual so a
// tampered status (e.g. FAILED flipped to SUCCESS) is rejected.
//
app.post(
  "/api/payment/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    let payload;
    try {
      payload = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "invalid_json" });
    }
    const { payment_id, status, signature } = payload || {};
    if (!payment_id || !status || !signature) {
      return badRequest(res, "payment_id, status and signature are required");
    }

    const expected = crypto
      .createHmac("sha256", GATEWAY_SECRET)
      .update(payment_id + ":" + status)
      .digest("hex");

    const sigBuf = Buffer.from(String(signature), "hex");
    const expBuf = Buffer.from(expected, "hex");
    if (
      sigBuf.length !== expBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expBuf)
    ) {
      return res.status(401).json({ error: "bad_signature" });
    }

    try {
      // Single transaction: payment row -> booking row -> seat row.
      const client = await db.pool.connect();
      try {
        await client.query("BEGIN");

        const payRes = await client.query(
          "UPDATE payments " +
            "SET status = $2, updated_at = NOW() " +
            "WHERE payment_id = $1 " +
            "RETURNING booking_ref, status AS previous_status",
          [payment_id, status]
        );

        if (payRes.rowCount === 0) {
          await client.query("ROLLBACK");
          return res.status(404).json({ error: "payment_not_found" });
        }

        // Idempotency: a re-delivered webhook that has already applied the
        // final state should not trigger a second seat-sale.
        if (payRes.rows[0].previous_status !== "PENDING") {
          await client.query("COMMIT");
          return res.json({ ok: true, replayed: true });
        }

        const bookingRef = payRes.rows[0].booking_ref;
        if (status === "SUCCESS") {
          await client.query(
            "UPDATE bookings SET status = 'CONFIRMED', payment_status = 'PAID' WHERE booking_ref = $1",
            [bookingRef]
          );
          await client.query(
            "UPDATE seat_status " +
              "SET status = 'SOLD', hold_expires_at = NULL, updated_at = NOW() " +
              "WHERE seat_id = (SELECT seat_id FROM bookings WHERE booking_ref = $1) " +
              "  AND status = 'HELD'",
            [bookingRef]
          );
        } else {
          await client.query(
            "UPDATE bookings SET status = 'CANCELLED', payment_status = 'FAILED' WHERE booking_ref = $1",
            [bookingRef]
          );
          await client.query(
            "UPDATE seat_status " +
              "SET status = 'AVAILABLE', held_by = NULL, held_at = NULL, " +
              "    hold_expires_at = NULL, updated_at = NOW() " +
              "WHERE seat_id = (SELECT seat_id FROM bookings WHERE booking_ref = $1) " +
              "  AND status = 'HELD'",
            [bookingRef]
          );
        }

        await client.query("COMMIT");
        res.json({ ok: true });
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.error("/api/payment/webhook", err);
      res.status(500).json({ error: "internal_error" });
    }
  }
);

// =============================================================================
// OTP
// =============================================================================
app.post("/api/otp/send", async (req, res) => {
  const { phone } = req.body || {};
  if (!isValidPhone(phone)) {
    return badRequest(res, "phone must be 8-15 digits, optional leading +");
  }
  try {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    await db.query(
      "INSERT INTO otp_codes (phone, code, expires_at) VALUES ($1, $2, NOW() + INTERVAL '5 minutes')",
      [phone, code]
    );
    // In production this would SMS the code. For the demo we echo it so the
    // mock-gateway page can autofill it. Disable by setting OTP_DEMO_ECHO=0.
    const demo = process.env.OTP_DEMO_ECHO !== "0";
    res.json({ ok: true, demoCode: demo ? code : undefined, demo_code: demo ? code : undefined });
  } catch (err) {
    console.error("/api/otp/send", err);
    res.status(500).json({ error: "internal_error" });
  }
});

app.post("/api/otp/verify", async (req, res) => {
  const { phone, code } = req.body || {};
  if (!isValidPhone(phone) || !code) {
    return badRequest(res, "phone and code are required");
  }
  try {
    const result = await db.query(
      "SELECT id FROM otp_codes " +
        "WHERE phone = $1 AND code = $2 " +
        "  AND consumed_at IS NULL " +
        "  AND expires_at > NOW() " +
        "ORDER BY id DESC LIMIT 1",
      [phone, code]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: "invalid_or_expired" });
    }
    await db.query("UPDATE otp_codes SET consumed_at = NOW() WHERE id = $1", [
      result.rows[0].id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error("/api/otp/verify", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// =============================================================================
// BOOKING STATUS (used by the frontend to poll after payment)
// =============================================================================
app.get("/api/bookings/:ref", async (req, res) => {
  if (!BOOKING_REF_RE.test(req.params.ref)) {
    return badRequest(res, "invalid booking_ref");
  }
  try {
    const result = await db.query(
      "SELECT b.booking_ref, b.status, b.payment_status, b.phone, b.created_at, b.updated_at, " +
        "       s.showtime_id, s.row_number, s.seat_number, " +
        "       m.title AS movie_title, t.name AS theatre_name, " +
        "       st.show_date, st.show_time " +
        "FROM bookings b " +
        "JOIN seats     s  ON s.id  = b.seat_id " +
        "JOIN showtimes st ON st.id = s.showtime_id " +
        "JOIN movies    m  ON m.id  = st.movie_id " +
        "JOIN theatres  t  ON t.id  = st.theatre_id " +
        "WHERE b.booking_ref = $1",
      [req.params.ref]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "not_found" });
    }
    res.json(adaptBooking(result.rows[0]));
  } catch (err) {
    console.error("/api/bookings/:ref", err);
    res.status(500).json({ error: "internal_error" });
  }
});

// =============================================================================
// FRONTEND STATIC FILES  (must come AFTER all /api routes)
// =============================================================================
const FRONTEND_DIR =
  process.env.FRONTEND_DIR ||
  path.join(__dirname, "..", "..", "frontend");

app.use(express.static(FRONTEND_DIR));

// SPA-style fallback: any non-/api GET returns index.html so client-side
// routes work after a refresh.
app.get(/^\/(?!api\/|health$|webhooks\/).*/, (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, "index.html"));
});

// =============================================================================
// BOOT
// =============================================================================
app.listen(PORT, () => {
  console.log("[server] listening on http://localhost:" + PORT);
  // Start the cleanup worker in-process. Disabling with WORKER_DISABLED=1
  // is useful for unit tests that want to manage their own hold state.
  if (process.env.WORKER_DISABLED !== "1") {
    worker.start();
  }
});
