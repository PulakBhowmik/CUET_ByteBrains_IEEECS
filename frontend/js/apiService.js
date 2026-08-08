// =============================================================================
// apiService.js
// =============================================================================
// The ONLY module in the frontend that knows whether data comes from the mock
// layer or the real Node.js + Express + PostgreSQL backend.
//
// app.js MUST go through the `api` object below. It must never call fetch()
// or read from mockData directly.
// =============================================================================

(function (global) {
  // -- helpers ---------------------------------------------------------------

  function randomDelay() {
    const min = CONFIG.MOCK_DELAY_MIN_MS;
    const max = CONFIG.MOCK_DELAY_MAX_MS;
    const ms = Math.floor(Math.random() * (max - min + 1)) + min;
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // Deep clone so the mock layer never leaks internal references to callers
  // (callers are allowed to treat the response as plain data).
  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  // Auto-expire HELD seats whose hold window has passed. This mirrors what the
  // future backend will do on every read of the seats endpoint.
  function reapExpiredHolds(seats) {
    const now = Date.now();
    for (const seat of seats) {
      if (seat.status === "HELD" && seat.holdExpiresAt) {
        if (new Date(seat.holdExpiresAt).getTime() <= now) {
          seat.status = "AVAILABLE";
          seat.holdExpiresAt = null;
        }
      }
    }
    return seats;
  }

  // Custom error class so app.js can distinguish HTTP-style failures (409,
  // 404, 500, ...) consistently regardless of mock vs real backend.
  function ApiError(status, message, payload) {
    this.name = "ApiError";
    this.status = status;
    this.message = message;
    this.payload = payload || null;
  }
  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  // -- real backend implementation ------------------------------------------

  async function request(endpoint, options) {
    options = options || {};
    const url = CONFIG.API_BASE_URL + endpoint;

    let response;
    try {
      response = await fetch(url, {
        method: options.method || "GET",
        headers: Object.assign(
          { "Content-Type": "application/json" },
          options.headers || {}
        ),
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
    } catch (networkErr) {
      throw new ApiError(0, "Network error. Please check your connection.");
    }

    let data = null;
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (e) {
        data = { raw: text };
      }
    }

    if (!response.ok) {
      const message =
        (data && (data.message || data.error)) ||
        "Request failed with status " + response.status;
      throw new ApiError(response.status, message, data);
    }

    return data;
  }

  // -- mock backend implementation -------------------------------------------

  function getMoviesMock() {
    return randomDelay().then(function () {
      return clone(mockData.movies);
    });
  }

  function getShowtimesMock(movieId) {
    return randomDelay().then(function () {
      const list = mockData.showtimes.filter(function (s) {
        return s.movieId === movieId;
      });
      if (list.length === 0) {
        // Mimic a 404-ish response but resolve with empty array so the UI
        // can render an "empty" placeholder cleanly.
        return [];
      }
      return clone(list);
    });
  }

  function getSeatsMock(showtimeId) {
    return randomDelay().then(function () {
      const seats = mockData.seatsByShowtime[showtimeId];
      if (!seats) {
        throw new ApiError(404, "Showtime not found");
      }
      reapExpiredHolds(seats);
      return clone(seats);
    });
  }

  function holdSeatMock(payload) {
    const showtimeId = payload && payload.showtimeId;
    const seatId = payload && payload.seatId;
    const phone = payload && payload.phone;

    if (!showtimeId || !seatId || !phone) {
      return randomDelay().then(function () {
        throw new ApiError(400, "Missing required fields");
      });
    }

    return randomDelay().then(function () {
      const seats = mockData.seatsByShowtime[showtimeId];
      if (!seats) {
        throw new ApiError(404, "Showtime not found");
      }

      // Reap first so we don't hand out an already-expired hold.
      reapExpiredHolds(seats);

      const seat = seats.find(function (s) {
        return s.id === seatId;
      });
      if (!seat) {
        throw new ApiError(404, "Seat not found");
      }

      if (seat.status === "BOOKED") {
        throw new ApiError(409, "Seat already taken");
      }
      if (seat.status === "HELD") {
        throw new ApiError(409, "Seat already taken");
      }

      // AVAILABLE -> HELD.
      seat.status = "HELD";
      const expires = new Date(
        Date.now() + CONFIG.HOLD_DURATION_MINUTES * 60 * 1000
      );
      seat.holdExpiresAt = expires.toISOString();

      return {
        success: true,
        bookingRef: mockData.generateBookingRef(),
        showtimeId: showtimeId,
        seatId: seat.id,
        seatNumber: seat.seatNumber,
        status: "HELD",
        holdExpiresAt: seat.holdExpiresAt,
      };
    });
  }

  // -- public api ------------------------------------------------------------

  const api = {
    getMovies: function () {
      if (CONFIG.USE_MOCK_API) return getMoviesMock();
      return request("/movies");
    },

    getShowtimes: function (movieId) {
      if (CONFIG.USE_MOCK_API) return getShowtimesMock(movieId);
      return request("/movies/" + encodeURIComponent(movieId) + "/showtimes");
    },

    getSeats: function (showtimeId) {
      if (CONFIG.USE_MOCK_API) return getSeatsMock(showtimeId);
      return request(
        "/showtimes/" + encodeURIComponent(showtimeId) + "/seats"
      );
    },

    holdSeat: function (data) {
      if (CONFIG.USE_MOCK_API) return holdSeatMock(data);
      return request("/holds", {
        method: "POST",
        body: {
          showtimeId: data.showtimeId,
          seatId: data.seatId,
          phone: data.phone,
        },
      });
    },
  };

  // Expose ApiError too so app.js can do `instanceof api.ApiError` if desired.
  api.ApiError = ApiError;

  global.api = api;
})(window);