const express = require("express");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");
const crypto = require("crypto");
const db = require("./db");

const app = express();
const PORT = process.env.PORT || 3000;
const HOLD_TTL_SECONDS = parseInt(process.env.HOLD_TTL_SECONDS || "300");
const GATEWAY_SECRET = process.env.GATEWAY_SECRET || "z2p-2026-secret";

// Middleware
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(cors());

// ========================
// HEALTH CHECK ENDPOINT
// ========================
app.get("/health", async (req, res) => {
  try {
    // Fast health check - doesn't wait for gateway
    res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(200).json({ status: "ok" }); // Always return 200 even if db is down
  }
});

// ========================
// MOVIES ENDPOINT
// ========================
app.get("/api/movies", async (req, res) => {
  try {
    const result = await db.query("SELECT * FROM movies ORDER BY release_date DESC");
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch movies" });
  }
});

// ========================
// SHOWTIMES ENDPOINT
// ========================
app.get("/api/showtimes", async (req, res) => {
  try {
    const { movieId, theatreId, date } = req.query;
    let query = `
      SELECT s.*, m.title as movie_title, t.name as theatre_name 
      FROM showtimes s
      JOIN movies m ON s.movie_id = m.id
      JOIN theatres t ON s.theatre_id = t.id
      WHERE 1=1
    `;
    const params = [];

    if (movieId) {
      params.push(movieId);
      query += ` AND s.movie_id = $${params.length}`;
    }
    if (theatreId) {
      params.push(theatreId);
      query += ` AND s.theatre_id = $${params.length}`;
    }
    if (date) {
      params.push(date);
      query += ` AND s.show_date = $${params.length}`;
    }

    query += " ORDER BY s.show_date, s.show_time";

    const result = await db.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch showtimes" });
  }
});

// ========================
// SEAT MAP ENDPOINT (GET /api/showtimes/:id/seats)
// ========================
app.get("/api/showtimes/:id/seats", async (req, res) => {
  try {
    const { id } = req.params;

    const result = await db.query(`
      SELECT 
        s.id,
        s.row_number,
        s.seat_number,
        COALESCE(ss.status, 'AVAILABLE') as status,
        COALESCE(ss.hold_expires_at, NULL) as hold_expires_at
      FROM seats s
      LEFT JOIN seat_status ss ON s.id = ss.seat_id
      WHERE s.showtime_id = $1
      ORDER BY s.row_number, s.seat_number
    `, [id]);

    // Clean up expired holds
    for (const seat of result.rows) {
      if (seat.status === 'HELD' && seat.hold_expires_at && new Date(seat.hold_expires_at) < new Date()) {
        await db.query(
          "UPDATE seat_status SET status = 'AVAILABLE', held_by = NULL, hold_expires_at = NULL WHERE seat_id = $1",
          [seat.id]
        );
        seat.status = 'AVAILABLE';
        seat.hold_expires_at = null;
      }
    }

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch seat map" });
  }
});

// ========================
// HOLD SEAT ENDPOINT (POST /api/seats/hold)
// ========================
app.post("/api/seats/hold", async (req, res) => {
  try {
    const { seatId, userId, phone } = req.body;

    if (!seatId || !userId || !phone) {
      return res.status(400).json({ error: "Missing required fields: seatId, userId, phone" });
    }

    // Get seat info
    const seatResult = await db.query("SELECT * FROM seats WHERE id = $1", [seatId]);
    if (seatResult.rows.length === 0) {
      return res.status(404).json({ error: "Seat not found" });
    }

    const seat = seatResult.rows[0];

    // Check if seat is available
    const statusResult = await db.query(
      "SELECT * FROM seat_status WHERE seat_id = $1",
      [seatId]
    );

    const status = statusResult.rows[0];
    if (status && status.status !== 'AVAILABLE') {
      return res.status(409).json({ error: "Seat is not available" });
    }

    // Create booking reference
    const bookingRef = `bk_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // Hold the seat
    const holdExpiresAt = new Date(Date.now() + HOLD_TTL_SECONDS * 1000);

    if (status) {
      await db.query(
        "UPDATE seat_status SET status = 'HELD', held_by = $1, held_at = NOW(), hold_expires_at = $2 WHERE seat_id = $3",
        [userId, holdExpiresAt, seatId]
      );
    } else {
      await db.query(
        "INSERT INTO seat_status (seat_id, status, held_by, held_at, hold_expires_at) VALUES ($1, 'HELD', $2, NOW(), $3)",
        [seatId, userId, holdExpiresAt]
      );
    }

    // Create booking record
    const bookingResult = await db.query(
      `INSERT INTO bookings (booking_ref, user_id, showtime_id, seat_id, status, payment_status)
       VALUES ($1, $2, $3, $4, 'PENDING', 'UNPAID')
       RETURNING *`,
      [bookingRef, userId, seat.showtime_id, seatId]
    );

    res.status(200).json({
      bookingRef,
      seatId,
      holdExpiresAt,
      ttlSeconds: HOLD_TTL_SECONDS
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to hold seat" });
  }
});

// ========================
// INITIATE PAYMENT ENDPOINT
// ========================
app.post("/api/payment/charge", async (req, res) => {
  try {
    const { bookingRef, amount, phone } = req.body;

    if (!bookingRef || !amount) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // Get booking
    const bookingResult = await db.query(
      "SELECT * FROM bookings WHERE booking_ref = $1",
      [bookingRef]
    );

    if (bookingResult.rows.length === 0) {
      return res.status(404).json({ error: "Booking not found" });
    }

    // Call gateway for payment
    const gatewayResponse = await fetch("http://gateway:9000/charge", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": bookingRef
      },
      body: JSON.stringify({
        amount,
        currency: "BDT",
        booking_ref: bookingRef,
        callback_url: "http://backend:3000/webhooks/payment"
      })
    });

    const paymentData = await gatewayResponse.json();

    // Store payment record
    await db.query(
      `INSERT INTO payments (payment_id, booking_ref, amount, currency, status)
       VALUES ($1, $2, $3, 'BDT', 'PENDING')`,
      [paymentData.payment_id, bookingRef, amount]
    );

    // Respond immediately (don't wait for callback)
    res.status(202).json({
      paymentId: paymentData.payment_id,
      status: "PENDING",
      bookingRef
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to initiate payment" });
  }
});

// ========================
// PAYMENT WEBHOOK ENDPOINT
// ========================
app.post("/webhooks/payment", async (req, res) => {
  try {
    // Verify signature
    const signature = req.get("X-Signature");
    const rawBody = req.rawBody || JSON.stringify(req.body);
    const expected = crypto
      .createHmac("sha256", GATEWAY_SECRET)
      .update(rawBody)
      .digest("hex");

    if (signature && signature !== expected) {
      console.warn("Invalid signature received");
      return res.status(401).json({ error: "Invalid signature" });
    }

    const { event_id, payment_id, booking_ref, status, amount } = req.body;

    // Check for duplicate
    const existingEvent = await db.query(
      "SELECT * FROM processed_events WHERE event_id = $1",
      [event_id]
    );

    if (existingEvent.rows.length > 0) {
      // Duplicate callback - return 200 but don't process
      console.log(`Duplicate event received: ${event_id}`);
      return res.status(200).json({ ok: true });
    }

    // Record event as processed
    await db.query(
      "INSERT INTO processed_events (event_id, event_type, payment_id, booking_ref, status) VALUES ($1, 'PAYMENT', $2, $3, $4)",
      [event_id, payment_id, booking_ref, status]
    );

    if (status === "SUCCEEDED") {
      // Update payment status
      await db.query(
        "UPDATE payments SET status = 'SUCCEEDED', updated_at = NOW() WHERE payment_id = $1",
        [payment_id]
      );

      // Confirm booking
      await db.query(
        "UPDATE bookings SET status = 'CONFIRMED', payment_status = 'PAID', confirmed_at = NOW() WHERE booking_ref = $1",
        [booking_ref]
      );

      // Mark seat as booked
      const bookingResult = await db.query(
        "SELECT seat_id FROM bookings WHERE booking_ref = $1",
        [booking_ref]
      );

      if (bookingResult.rows.length > 0) {
        await db.query(
          "UPDATE seat_status SET status = 'BOOKED' WHERE seat_id = $1",
          [bookingResult.rows[0].seat_id]
        );
      }
    } else if (status === "FAILED") {
      // Update payment status
      await db.query(
        "UPDATE payments SET status = 'FAILED', updated_at = NOW() WHERE payment_id = $1",
        [payment_id]
      );

      // Release hold
      const bookingResult = await db.query(
        "SELECT seat_id FROM bookings WHERE booking_ref = $1",
        [booking_ref]
      );

      if (bookingResult.rows.length > 0) {
        await db.query(
          "UPDATE seat_status SET status = 'AVAILABLE', held_by = NULL, hold_expires_at = NULL WHERE seat_id = $1",
          [bookingResult.rows[0].seat_id]
        );
      }
    }

    // Always return 200
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Webhook error:", err);
    res.status(200).json({ ok: true }); // Still return 200 to prevent retries
  }
});

// ========================
// OTP SEND ENDPOINT
// ========================
app.post("/api/otp/send", async (req, res) => {
  try {
    const { phone, bookingRef } = req.body;

    if (!phone || !bookingRef) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // Send OTP via gateway
    await fetch("http://gateway:9000/otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone,
        ref: bookingRef,
        callback_url: "http://backend:3000/webhooks/otp"
      })
    });

    // Create OTP record
    await db.query(
      "INSERT INTO otps (ref, phone, status) VALUES ($1, $2, 'PENDING') ON CONFLICT (ref) DO UPDATE SET status = 'PENDING'",
      [bookingRef, phone]
    );

    res.status(202).json({ message: "OTP sent", ref: bookingRef });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to send OTP" });
  }
});

// ========================
// OTP VERIFY ENDPOINT
// ========================
app.post("/api/otp/verify", async (req, res) => {
  try {
    const { bookingRef, code } = req.body;

    if (!bookingRef || !code) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // Verify with gateway
    const response = await fetch("http://gateway:9000/otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ref: bookingRef,
        code
      })
    });

    const result = await response.json();

    if (result.verified) {
      await db.query(
        "UPDATE otps SET status = 'VERIFIED', verified_at = NOW() WHERE ref = $1",
        [bookingRef]
      );
      res.status(200).json({ verified: true });
    } else {
      res.status(400).json({ verified: false, error: "Invalid OTP" });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "OTP verification failed" });
  }
});

// ========================
// OTP WEBHOOK ENDPOINT
// ========================
app.post("/webhooks/otp", async (req, res) => {
  try {
    const { ref, code, status } = req.body;

    // Store OTP code
    await db.query(
      "UPDATE otps SET code = $1, status = $2 WHERE ref = $3",
      [code, status === "DELIVERED" ? "PENDING" : status, ref]
    );

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error("OTP Webhook error:", err);
    res.status(200).json({ ok: true });
  }
});

// ========================
// BOOKING STATUS ENDPOINT
// ========================
app.get("/api/bookings/:bookingRef", async (req, res) => {
  try {
    const { bookingRef } = req.params;

    const result = await db.query(
      `SELECT b.*, s.row_number, s.seat_number, m.title as movie_title,
              sh.show_date, sh.show_time, p.payment_id, p.status as payment_status
       FROM bookings b
       JOIN seats s ON b.seat_id = s.id
       JOIN showtimes sh ON b.showtime_id = sh.id
       JOIN movies m ON sh.movie_id = m.id
       LEFT JOIN payments p ON b.booking_ref = p.booking_ref
       WHERE b.booking_ref = $1`,
      [bookingRef]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Booking not found" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch booking" });
  }
});

// ========================
// START SERVER
// ========================
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});