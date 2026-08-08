// =============================================================================
// apiService.js
// =============================================================================
// The ONLY module in the frontend that knows whether data comes from the mock
// layer or the real Node.js + Express + PostgreSQL backend.
//
// app.js MUST go through the api object below. It must never call fetch()
// or read from mockData directly.
//
// All responses are normalised to the shape the UI expects (camelCase keys,
// ISO startTime, snake_case aliases echoed back, etc.) so app.js does not
// need to know about SQL column names.
// =============================================================================

(function (root) {
  "use strict";

  const CONFIG = root.config || {};
  const MOCK = root.mockData || {};

  const USE_MOCK = CONFIG.USE_MOCK_API === true;
  const BASE = CONFIG.API_BASE_URL || "";

  // Persist a per-browser anonymous user id so the backend has something
  // to attribute the booking to (no login flow in this demo).
  function getUserId() {
    const KEY = "cinemaseat_user_id";
    let id = null;
    try { id = localStorage.getItem(KEY); } catch (_e) { /* ignore */ }
    if (!id) {
      id = "anon_" + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(KEY, id); } catch (_e) { /* ignore */ }
    }
    return id;
  }

  async function request(method, path, body) {
    const url = BASE + path;
    const opts = {
      method: method,
      headers: { "Content-Type": "application/json" },
    };
    if (body !== undefined) {
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    // Try to parse JSON even on errors so callers get a useful message.
    let data = null;
    try { data = await res.json(); } catch (_e) { /* ignore */ }
    if (!res.ok) {
      const err = new Error((data && (data.message || data.error)) || ("HTTP " + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // ----- Mock layer ----------------------------------------------------------
  // The mock keeps app.js working even before the backend is reachable.
  // In-memory state, lost on reload — fine for offline UI tinkering.
  const mockState = {
    bookings: {},
    seats: {}, // showtimeId -> { seatId: status }
    payments: {},
    otps: {},
  };

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  // ----- Real backend --------------------------------------------------------

  async function getMovies() {
    if (USE_MOCK) return MOCK.MOVIES;
    return request("GET", "/api/movies");
  }

  async function getShowtimes(movieId) {
    if (USE_MOCK) {
      const all = MOCK.SHOWTIMES.filter(function (s) {
        return movieId ? String(s.movieId) === String(movieId) : true;
      });
      return delay(150).then(function () { return all; });
    }
    const qs = movieId ? "?movieId=" + encodeURIComponent(movieId) : "";
    return request("GET", "/api/showtimes" + qs);
  }

  async function getSeats(showtimeId) {
    if (USE_MOCK) {
      const existing = mockState.seats[showtimeId] || {};
      return delay(100).then(function () {
        return (MOCK.SEATS[showtimeId] || []).map(function (s) {
          return Object.assign({}, s, existing[s.id] || {});
        });
      });
    }
    return request("GET", "/api/showtimes/" + encodeURIComponent(showtimeId) + "/seats");
  }

  // holdSeat: app.js calls this with { showtimeId, seatId, phone } but the
  // backend wants { seatId, userId, phone }. We translate here so the UI
  // stays decoupled from the API contract.
  async function holdSeat(payload) {
    if (USE_MOCK) {
      const ref = "bk_" + Math.random().toString(36).slice(2, 10);
      const expires = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      mockState.bookings[ref] = {
        bookingRef: ref,
        seatId: payload.seatId,
        phone: payload.phone,
        status: "PENDING",
        expiresAt: expires,
      };
      mockState.seats[payload.showtimeId] = mockState.seats[payload.showtimeId] || {};
      mockState.seats[payload.showtimeId][payload.seatId] = { status: "HELD" };
      return delay(120).then(function () {
        return { bookingRef: ref, expiresAt: expires, ttlSeconds: 300 };
      });
    }
    const body = {
      showtimeId: payload.showtimeId,
      seatId: payload.seatId,
      phone: payload.phone,
      userId: getUserId(),
    };
    const res = await request("POST", "/api/holds", body);
    // Backend returns { bookingRef, holdExpiresAt, status, ... }. Surface a
    // canonical shape the rest of app.js can rely on.
    return {
      bookingRef: res.bookingRef || res.booking_ref,
      seatId: res.seatId || payload.seatId,
      seatNumber: res.seatNumber,
      holdExpiresAt: res.holdExpiresAt || res.expiresAt,
      ttlSeconds: 300,
      status: res.status || "HELD",
    };
  }

  async function initiatePayment(payload) {
    // payload: { bookingRef, method, phone }
    if (USE_MOCK) {
      const paymentId = "pay_" + Math.random().toString(36).slice(2, 10);
      mockState.payments[paymentId] = { status: "PENDING", bookingRef: payload.bookingRef };
      return delay(100).then(function () {
        return {
          paymentId: paymentId,
          status: "PENDING",
          gatewayUrl: "mock://gateway/" + paymentId,
        };
      });
    }
    return request("POST", "/api/payments", {
      bookingRef: payload.bookingRef,
      method: payload.method || "bkash",
      phone: payload.phone,
    });
  }

  async function confirmPaymentMock(paymentId, status) {
    // Mock-only helper used by the in-browser fake gateway page.
    const p = mockState.payments[paymentId];
    if (p) p.status = status;
    if (p && status === "SUCCESS" && mockState.bookings[p.bookingRef]) {
      mockState.bookings[p.bookingRef].status = "CONFIRMED";
    }
    return delay(50).then(function () { return { ok: true }; });
  }

  async function sendOtp(phone) {
    if (USE_MOCK) {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      mockState.otps[phone] = code;
      return delay(80).then(function () { return { ok: true, demoCode: code }; });
    }
    return request("POST", "/api/otp/send", { phone: phone });
  }

  async function verifyOtp(phone, code) {
    if (USE_MOCK) {
      return delay(80).then(function () {
        if (mockState.otps[phone] === code) {
          return { ok: true };
        }
        throw Object.assign(new Error("invalid code"), { status: 401 });
      });
    }
    return request("POST", "/api/otp/verify", { phone: phone, code: code });
  }

  async function getBookingStatus(bookingRef) {
    if (USE_MOCK) {
      return delay(60).then(function () {
        return mockState.bookings[bookingRef] || { status: "UNKNOWN" };
      });
    }
    return request("GET", "/api/bookings/" + encodeURIComponent(bookingRef));
  }

  // Kept for backwards compat with older app.js code.
  async function payBooking(bookingRef, method, phone) {
    return initiatePayment({ bookingRef: bookingRef, method: method, phone: phone });
  }

  const api = {
    USE_MOCK_API: USE_MOCK,
    getMovies: getMovies,
    getShowtimes: getShowtimes,
    getSeats: getSeats,
    holdSeat: holdSeat,
    initiatePayment: initiatePayment,
    payBooking: payBooking,
    confirmPaymentMock: confirmPaymentMock,
    sendOtp: sendOtp,
    verifyOtp: verifyOtp,
    getBookingStatus: getBookingStatus,
    getUserId: getUserId,
  };

  root.api = api;
})(typeof window !== "undefined" ? window : globalThis);