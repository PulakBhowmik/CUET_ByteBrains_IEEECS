// =============================================================================
// app.js — CinemaSeat Express application
// =============================================================================
// Production Express app.  Uses the existing PostgreSQL connection from db.js
// for ALL data access.  No in-memory fallback, no Mongo, no second pool.
//
// Mounted by server.js (which also boots the background worker) but usable
// directly by tests via supertest (no listen() in this file).
// =============================================================================

const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const db = require("./db");
const env = require("./config/env");
const requestLogger = require("./middleware/requestLogger");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");
const ApiError = require("./utils/apiError");
const asyncHandler = require("./utils/asyncHandler");
const { formatBookingRef } = require("./utils/bookingRef");

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

const PHONE_RE = /^\+?[0-9]{8,15}$/;
const isValidPhone = (p) => typeof p === "string" && PHONE_RE.test(p);

function asIntParam(value) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}

// Frontend-friendly field adapters so we never leak SQL column names.
function adaptMovie(row) {
  return {
    id: String(row.id),
    title: row.title,
    genre: row.genre,
    duration: row.duration_minutes,
    rating: row.rating != null ? Number(row.rating) : null,
    poster: row.poster_url,
    banner: row.banner_url,
    description: row.description,
  };
}

function adaptShowtime(row) {
  // Handle Date objects from PostgreSQL
  let dateStr = row.show_date;
  if (row.show_date instanceof Date) {
    // Convert Date to YYYY-MM-DD format
    dateStr = row.show_date.toISOString().split('T')[0];
  } else if (typeof row.show_date === 'string') {
    dateStr = row.show_date;
  }
  
  const startTime =
    dateStr && row.show_time
      ? new Date(dateStr + "T" + String(row.show_time) + "Z").toISOString()
      : null;
  return {
    id: String(row.id),
    movieId: String(row.movie_id),
    theatreId: String(row.theatre_id),
    theatreName: row.theatre_name,
    location: row.location || row.theatre_location || null,
    date: dateStr || null,
    time: row.show_time ? String(row.show_time) : null,
    startTime,
    price: row.price != null ? Number(row.price) : null,
  };
}

function adaptSeat(row) {
  return {
    id: String(row.seat_id),
    showtimeId: String(row.showtime_id),
    row: row.row_number,
    number: row.seat_number,
    seatNumber: String(row.row_number) + String(row.seat_number),
    price: row.price != null ? Number(row.price) : null,
    status: row.status,
    holdExpiresAt: row.hold_expires_at || null,
  };
}

function adaptBooking(row) {
  return {
    bookingRef: row.booking_ref,
    status: row.status,
    paymentStatus: row.payment_status,
    phone: row.phone,
    showtimeId: row.showtime_id != null ? String(row.showtime_id) : null,
    seatId: row.seat_id != null ? String(row.seat_id) : null,
    seatNumber:
      row.row_number != null && row.seat_number != null
        ? String(row.row_number) + String(row.seat_number)
        : null,
    movieTitle: row.movie_title,
    theatreName: row.theatre_name,
    location: row.theatre_location || row.location || null,
    date: row.show_date ? String(row.show_date) : null,
    time: row.show_time ? String(row.show_time) : null,
    startTime:
      row.show_date && row.show_time
        ? new Date(
            String(row.show_date) + "T" + String(row.show_time) + "Z"
          ).toISOString()
        : null,
    totalAmount: row.total_amount != null ? Number(row.total_amount) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Best-effort monotonic booking reference.  Reads the highest existing ref
// from PostgreSQL on first use and then increments in-memory for the life of
// the process.  Each /api/holds call gets a fresh number — this matches the
// BK001, BK002 ... format the tests / frontend expect.
let _bookingCounterCache = null;
async function nextBookingRef() {
  if (_bookingCounterCache === null) {
    const r = await db.query(
      `SELECT booking_ref FROM bookings
        WHERE booking_ref ~ '^BK[0-9]+$'
        ORDER BY LENGTH(booking_ref) DESC, booking_ref DESC
        LIMIT 1`
    );
    if (r.rows.length > 0) {
      const n = parseInt(String(r.rows[0].booking_ref).slice(2), 10);
      _bookingCounterCache = Number.isFinite(n) ? n : 100;
    } else {
      _bookingCounterCache = 100;
    }
  }
  _bookingCounterCache += 1;
  return formatBookingRef(_bookingCounterCache);
}

// ------------------------------------------------------------------
// App setup
// ------------------------------------------------------------------

const app = express();

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin:
      env.FRONTEND_ORIGIN === "*" ? true : env.FRONTEND_ORIGIN.split(","),
    credentials: false,
  })
);
app.use(express.json({ limit: "64kb" }));
app.use(requestLogger);

// Lightweight rate limit on the API surface (writes especially).  Disabled
// in NODE_ENV=test so the supertest suite can hit the same path repeatedly.
const writeLimiter =
  env.NODE_ENV === "test"
    ? (_req, _res, next) => next()
    : rateLimit({
        windowMs: 60 * 1000,
        limit: 120,
        standardHeaders: "draft-7",
        legacyHeaders: false,
      });

// ------------------------------------------------------------------
// HEALTH  (must NEVER depend on the payment gateway)
// ------------------------------------------------------------------

app.get(
  "/health",
  asyncHandler(async (_req, res) => {
    res.json({
      status: "ok",
      service: "cinemaseat-backend",
      time: new Date().toISOString(),
    });
  })
);

// ------------------------------------------------------------------
// MOVIES
// ------------------------------------------------------------------

app.get(
  "/api/movies",
  asyncHandler(async (_req, res) => {
    const r = await db.query(
      `SELECT * FROM movies ORDER BY release_date DESC NULLS LAST, id ASC`
    );
    res.json(r.rows.map(adaptMovie));
  })
);

// ------------------------------------------------------------------
// SHOWTIMES — list per movie
// ------------------------------------------------------------------

app.get(
  "/api/movies/:movieId/showtimes",
  asyncHandler(async (req, res) => {
    const movieId = asIntParam(req.params.movieId);
    if (movieId === null) {
      throw ApiError.badRequest("movieId must be a number");
    }
    const r = await db.query(
      `SELECT s.*, m.title AS movie_title, t.name AS theatre_name,
              t.location AS theatre_location
         FROM showtimes s
         JOIN movies   m ON s.movie_id   = m.id
         JOIN theatres t ON s.theatre_id = t.id
        WHERE s.movie_id = $1
        ORDER BY s.show_date, s.show_time`,
      [movieId]
    );
    res.json(r.rows.map(adaptShowtime));
  })
);

// Top-level showtimes listing (filterable).  Kept for the API completeness.
app.get(
  "/api/showtimes",
  asyncHandler(async (req, res) => {
    const { movieId, theatreId, date } = req.query;
    const filters = [];
    const params = [];
    if (movieId) {
      const m = asIntParam(movieId);
      if (m === null) throw ApiError.badRequest("movieId must be a number");
      params.push(m);
      filters.push(`s.movie_id = $${params.length}`);
    }
    if (theatreId) {
      const t = asIntParam(theatreId);
      if (t === null)
        throw ApiError.badRequest("theatreId must be a number");
      params.push(t);
      filters.push(`s.theatre_id = $${params.length}`);
    }
    if (date) {
      params.push(date);
      filters.push(`s.show_date = $${params.length}`);
    }
    const where = filters.length ? "WHERE " + filters.join(" AND ") : "";
    const r = await db.query(
      `SELECT s.*, m.title AS movie_title, t.name AS theatre_name,
              t.location AS theatre_location
         FROM showtimes s
         JOIN movies   m ON s.movie_id   = m.id
         JOIN theatres t ON s.theatre_id = t.id
         ${where}
        ORDER BY s.show_date, s.show_time`,
      params
    );
    res.json(r.rows.map(adaptShowtime));
  })
);

// ------------------------------------------------------------------
// SEAT MAP for a showtime
// ------------------------------------------------------------------
// On every read we also opportunistically release expired HELD rows for the
// same showtime, so the seat map is always self-consistent even if the
// background worker is delayed or disabled (e.g. tests).
// ------------------------------------------------------------------

app.get(
  "/api/showtimes/:showtimeId/seats",
  asyncHandler(async (req, res) => {
    const showtimeId = asIntParam(req.params.showtimeId);
    if (showtimeId === null) {
      throw ApiError.badRequest("showtimeId must be a number");
    }
    // Opportunistic cleanup.  Fire-and-forget; we don't want to fail the read
    // if the cleanup hiccups.
    try {
      await db.query(
        `UPDATE seat_status ss
            SET status = 'AVAILABLE',
                held_by = NULL,
                held_at = NULL,
                hold_expires_at = NULL,
                updated_at = NOW()
           FROM seats s
          WHERE ss.seat_id = s.id
            AND s.showtime_id = $1
            AND ss.status = 'HELD'
            AND ss.hold_expires_at IS NOT NULL
            AND ss.hold_expires_at < NOW()`,
        [showtimeId]
      );
    } catch (e) {
      console.error("[seats] opportunistic cleanup failed:", e.message);
    }

    const r = await db.query(
      `SELECT s.id AS seat_id, s.showtime_id, s.row_number, s.seat_number,
              s.category, st.price AS price,
              ss.status, ss.hold_expires_at
         FROM seats s
         JOIN showtimes   st ON st.id = s.showtime_id
         JOIN seat_status ss ON ss.seat_id = s.id
        WHERE s.showtime_id = $1
        ORDER BY s.row_number, s.seat_number`,
      [showtimeId]
    );
    res.json(r.rows.map(adaptSeat));
  })
);

// ------------------------------------------------------------------
// HOLD A SEAT — the canonical concurrency story.
//
// We acquire a row-level lock with SELECT ... FOR UPDATE on the seat_status
// row.  Inside the same transaction we decide whether the seat can be held:
//   - BOOKED                → 409
//   - HELD & not expired    → 409
//   - AVAILABLE / HELD & expired → claim it
//
// The lock + status check in one statement is what makes 100 simultaneous
// callers safe: only one transaction can observe (and then update) the
// AVAILABLE row; everyone else waits, then re-evaluates and sees HELD.
// ------------------------------------------------------------------

app.post(
  "/api/holds",
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { showtimeId, seatId, phone } = req.body || {};
    if (!showtimeId || !seatId) {
      throw ApiError.badRequest("showtimeId and seatId are required");
    }
    if (!isValidPhone(phone)) {
      throw ApiError.badRequest(
        "phone must be 8-15 digits, optional leading +"
      );
    }
    const showtimeIdNum = asIntParam(showtimeId);
    const seatIdNum = asIntParam(seatId);
    if (showtimeIdNum === null || seatIdNum === null) {
      throw ApiError.badRequest("showtimeId/seatId must be numbers");
    }

    const result = await db.withTransaction(async (client) => {
      // 1. Lock the seat row + confirm it belongs to this showtime.
      const seatRes = await client.query(
        `SELECT s.id AS seat_id, s.showtime_id, s.row_number, s.seat_number,
                ss.status, ss.hold_expires_at
           FROM seats s
           JOIN seat_status ss ON ss.seat_id = s.id
          WHERE s.id = $1
            AND s.showtime_id = $2
          FOR UPDATE OF ss`,
        [seatIdNum, showtimeIdNum]
      );
      if (seatRes.rows.length === 0) {
        throw ApiError.notFound(
          "seat does not exist for this showtime"
        );
      }
      const seat = seatRes.rows[0];

      // 2. Decide based on current state.
      if (seat.status === "BOOKED") {
        throw ApiError.conflict("Seat already BOOKED");
      }
      if (
        seat.status === "HELD" &&
        seat.hold_expires_at &&
        new Date(seat.hold_expires_at).getTime() > Date.now()
      ) {
        throw ApiError.conflict("Seat is HELD by another customer");
      }

      // 3. Claim — single UPDATE that flips AVAILABLE or stale-HELD → HELD.
      const expiresAt = new Date(
        Date.now() + env.HOLD_TTL_SECONDS * 1000
      );
      await client.query(
        `UPDATE seat_status
            SET status = 'HELD',
                held_by = $2,
                held_at = NOW(),
                hold_expires_at = $3,
                updated_at = NOW()
          WHERE seat_id = $1`,
        [seat.seat_id, "user:" + (req.body.userId || "anon"), expiresAt]
      );

      // 4. Create the booking.
      const bookingRef = await nextBookingRef();
      await client.query(
        `INSERT INTO bookings
           (booking_ref, seat_id, user_id, phone, status, payment_status)
         VALUES ($1, $2, $3, $4, 'PENDING', 'UNPAID')`,
        [bookingRef, seat.seat_id, req.body.userId || "anon", phone]
      );

      return {
        bookingRef,
        seat,
        holdExpiresAt: expiresAt.toISOString(),
      };
    });

    res.status(201).json({
      success: true,
      bookingRef: result.bookingRef,
      showtimeId: showtimeIdNum,
      seatId: seatIdNum,
      seatNumber:
        String(result.seat.row_number) + String(result.seat.seat_number),
      status: "HELD",
      holdExpiresAt: result.holdExpiresAt,
    });
  })
);

// ------------------------------------------------------------------
// PAYMENT — initiate
// ------------------------------------------------------------------
// We trust the price stored in PostgreSQL, never anything sent by the client.
// The backend proxies the request to the configured mock gateway and stores
// the gateway payment id locally so the eventual callback can match it.
// ------------------------------------------------------------------

app.post(
  "/api/payments",
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { bookingRef, phone } = req.body || {};
    if (!bookingRef || !/^BK\d+$/.test(bookingRef)) {
      throw ApiError.badRequest("bookingRef is required and must match BK\\d+");
    }
    // Load booking + showtime price (server-side source of truth).
    const bRes = await db.query(
      `SELECT b.booking_ref, b.status, b.payment_status,
              s.id AS seat_id, s.showtime_id, st.price
         FROM bookings b
         JOIN seats     s  ON s.id  = b.seat_id
         JOIN showtimes st ON st.id = s.showtime_id
        WHERE b.booking_ref = $1`,
      [bookingRef]
    );
    if (bRes.rows.length === 0) {
      throw ApiError.notFound("booking not found");
    }
    const b = bRes.rows[0];
    if (b.status !== "PENDING") {
      throw ApiError.conflict("booking is " + b.status);
    }
    if (b.payment_status === "PAID") {
      throw ApiError.conflict("booking already PAID");
    }

    const amount = Number(b.price) + env.SERVICE_FEE;
    const callbackUrl =
      env.BACKEND_PUBLIC_URL + "/api/payments/callback";

    // Forward to the mock gateway.  Failures here are isolated; we still
    // return a clean 502 so the frontend can show a useful error.
    let gatewayRes;
    try {
      const r = await fetch(env.GATEWAY_BASE_URL + "/charge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          currency: env.CURRENCY,
          booking_ref: bookingRef,
          callback_url: callbackUrl,
          phone: phone || null,
        }),
      });
      if (!r.ok) {
        throw new Error("gateway " + r.status);
      }
      gatewayRes = await r.json();
    } catch (err) {
      console.error("[payments] gateway unreachable:", err.message);
      throw ApiError.badGateway(
        "payment gateway unavailable, please retry shortly"
      );
    }

    const paymentId =
      gatewayRes.payment_id || "pay_" + Math.random().toString(36).slice(2, 12);
    const gatewayStatus = gatewayRes.status || "PENDING";

    await db.query(
      `INSERT INTO payments
         (payment_id, booking_ref, method, phone, amount, status,
          idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (payment_id) DO NOTHING`,
      [
        paymentId,
        bookingRef,
        req.body.method || "bkash",
        phone || null,
        amount,
        gatewayStatus,
        bookingRef + ":" + (req.body.method || "bkash"),
      ]
    );

    res.status(201).json({
      paymentId,
      bookingRef,
      amount,
      currency: env.CURRENCY,
      status: gatewayStatus,
      gatewayUrl:
        gatewayRes.gateway_url ||
        gatewayRes.redirect_url ||
        "/mock-gateway.html?payment_id=" + paymentId,
    });
  })
);

// ------------------------------------------------------------------
// PAYMENT CALLBACK — async, idempotent.
// ------------------------------------------------------------------
// Gateway may re-deliver the same event_id.  We record every processed
// event_id in a UNIQUE table and short-circuit duplicates.  The first
// delivery atomically applies the state change inside a transaction.
// ------------------------------------------------------------------

app.post(
  "/api/payments/callback",
  writeLimiter,
  asyncHandler(async (req, res) => {
    const {
      event_id: eventId,
      paymentId,
      status,
    } = req.body || {};

    if (!eventId || !paymentId || !status) {
      throw ApiError.badRequest(
        "event_id, paymentId and status are required"
      );
    }
    if (!["SUCCEEDED", "FAILED", "REFUNDED"].includes(status)) {
      throw ApiError.badRequest(
        "status must be SUCCEEDED | FAILED | REFUNDED"
      );
    }

    const txResult = await db.withTransaction(async (client) => {
      // Idempotency check — INSERT-then-SELECT pattern under unique constraint.
      const insert = await client.query(
        `INSERT INTO processed_events
           (event_id, event_type, payment_id, booking_ref, status)
         VALUES ($1, 'PAYMENT', $2, NULL, $3)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING event_id`,
        [eventId, paymentId, status]
      );
      if (insert.rowCount === 0) {
        // Already processed — return current booking state for replay safety.
        const cur = await client.query(
          `SELECT b.status, b.payment_status
             FROM payments p
             JOIN bookings b ON b.booking_ref = p.booking_ref
            WHERE p.payment_id = $1`,
          [paymentId]
        );
        return {
          duplicate: true,
          bookingStatus: cur.rows[0] ? cur.rows[0].status : null,
        };
      }

      // Find the payment and its booking.
      const payRes = await client.query(
        `SELECT booking_ref, status FROM payments WHERE payment_id = $1`,
        [paymentId]
      );
      if (payRes.rows.length === 0) {
        throw ApiError.notFound("payment not found for callback");
      }
      const bookingRef = payRes.rows[0].booking_ref;

      // Apply the state change.
      if (status === "SUCCEEDED") {
        await client.query(
          `UPDATE payments SET status = 'SUCCEEDED', updated_at = NOW()
            WHERE payment_id = $1`,
          [paymentId]
        );
        await client.query(
          `UPDATE bookings
              SET status = 'CONFIRMED',
                  payment_status = 'PAID',
                  confirmed_at = NOW(),
                  updated_at = NOW()
            WHERE booking_ref = $1`,
          [bookingRef]
        );
        await client.query(
          `UPDATE seat_status
              SET status = 'BOOKED',
                  hold_expires_at = NULL,
                  updated_at = NOW()
            WHERE seat_id = (SELECT seat_id FROM bookings WHERE booking_ref = $1)`,
          [bookingRef]
        );
      } else {
        // FAILED or REFUNDED — release the hold and mark the booking dead.
        await client.query(
          `UPDATE payments SET status = $2, updated_at = NOW()
            WHERE payment_id = $1`,
          [paymentId, status]
        );
        await client.query(
          `UPDATE bookings
              SET status = 'CANCELLED',
                  payment_status = 'FAILED',
                  updated_at = NOW()
            WHERE booking_ref = $1`,
          [bookingRef]
        );
        await client.query(
          `UPDATE seat_status
              SET status = 'AVAILABLE',
                  held_by = NULL,
                  held_at = NULL,
                  hold_expires_at = NULL,
                  updated_at = NOW()
            WHERE seat_id = (SELECT seat_id FROM bookings WHERE booking_ref = $1)
              AND status = 'HELD'`,
          [bookingRef]
        );
      }

      // Stamp the processed_events row with the resolved booking_ref so a
      // future replay can be matched up.
      await client.query(
        `UPDATE processed_events SET booking_ref = $2 WHERE event_id = $1`,
        [eventId, bookingRef]
      );

      return { duplicate: false, bookingStatus: status === "SUCCEEDED" ? "CONFIRMED" : "CANCELLED" };
    });

    res.json({
      received: true,
      duplicate: txResult.duplicate,
      bookingStatus: txResult.bookingStatus,
    });
  })
);

// ------------------------------------------------------------------
// BOOKING STATUS — polled by the frontend after /payments
// ------------------------------------------------------------------

app.get(
  "/api/bookings/:bookingRef",
  asyncHandler(async (req, res) => {
    const ref = req.params.bookingRef;
    if (!/^BK\d+$/.test(ref)) {
      throw ApiError.badRequest("invalid bookingRef");
    }
    const r = await db.query(
      `SELECT b.booking_ref, b.status, b.payment_status, b.phone,
              b.created_at, b.updated_at,
              s.id AS seat_id, s.showtime_id,
              s.row_number, s.seat_number,
              m.title AS movie_title,
              t.name  AS theatre_name, t.location AS theatre_location,
              st.show_date, st.show_time,
              (SELECT amount FROM payments p
                WHERE p.booking_ref = b.booking_ref
                ORDER BY p.created_at DESC LIMIT 1) AS total_amount
         FROM bookings b
         JOIN seats     s  ON s.id  = b.seat_id
         JOIN showtimes st ON st.id = s.showtime_id
         JOIN movies    m  ON m.id  = st.movie_id
         JOIN theatres  t  ON t.id  = st.theatre_id
        WHERE b.booking_ref = $1`,
      [ref]
    );
    if (r.rows.length === 0) {
      throw ApiError.notFound("booking not found");
    }
    res.json(adaptBooking(r.rows[0]));
  })
);

// ------------------------------------------------------------------
// OTP — send / verify (light proxy to the mock gateway)
// ------------------------------------------------------------------

app.post(
  "/api/otp/send",
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { phone } = req.body || {};
    if (!isValidPhone(phone)) {
      throw ApiError.badRequest("phone must be 8-15 digits");
    }
    try {
      const r = await fetch(env.GATEWAY_BASE_URL + "/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      if (!r.ok) {
        throw new Error("gateway " + r.status);
      }
      const data = await r.json().catch(() => ({}));
      res.json({ ok: true, ...data });
    } catch (err) {
      console.error("[otp/send] gateway unreachable:", err.message);
      throw ApiError.badGateway("OTP gateway unavailable");
    }
  })
);

app.post(
  "/api/otp/verify",
  writeLimiter,
  asyncHandler(async (req, res) => {
    const { phone, code } = req.body || {};
    if (!isValidPhone(phone) || !code) {
      throw ApiError.badRequest("phone and code are required");
    }
    try {
      const r = await fetch(env.GATEWAY_BASE_URL + "/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code }),
      });
      if (!r.ok) {
        throw new Error("gateway " + r.status);
      }
      const data = await r.json().catch(() => ({}));
      res.json({ ok: true, ...data });
    } catch (err) {
      console.error("[otp/verify] gateway unreachable:", err.message);
      throw ApiError.badGateway("OTP gateway unavailable");
    }
  })
);

// ------------------------------------------------------------------
// Static frontend — mounted AFTER all /api routes so they always win.
// ------------------------------------------------------------------

const FRONTEND_DIR =
  process.env.FRONTEND_DIR ||
  path.join(__dirname, "..", "..", "frontend");

app.use(express.static(FRONTEND_DIR));

// SPA-style fallback for any non-/api GET that did not match a static file.
app.get(/^\/(?!api\/|health$).*/, (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, "index.html"));
});

// ------------------------------------------------------------------
// Error tail
// ------------------------------------------------------------------

app.use(notFound);
app.use(errorHandler);

module.exports = app;
