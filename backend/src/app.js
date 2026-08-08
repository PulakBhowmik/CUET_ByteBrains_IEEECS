const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const env = require("./config/env");
const requestLogger = require("./middleware/requestLogger");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");

const healthRoutes = require("./routes/health.routes");
const movieRoutes = require("./routes/movie.routes");
const showtimeRoutes = require("./routes/showtime.routes");
const holdRoutes = require("./routes/hold.routes");
const otpRoutes = require("./routes/otp.routes");
const paymentRoutes = require("./routes/payment.routes");
const bookingRoutes = require("./routes/booking.routes");

const app = express();

// Security + CORS — allow only the configured frontend origin.
app.use(helmet());
app.use(
  cors({
    origin: env.FRONTEND_ORIGIN === "*" ? true : env.FRONTEND_ORIGIN.split(","),
    credentials: false,
  })
);

// Body parsing. The 4-byte default is fine because our payloads are tiny.
app.use(express.json({ limit: "64kb" }));

// Request log to stdout.
app.use(requestLogger);

// Health check (no rate limit, no /api prefix).
app.use("/", healthRoutes);

// Lightweight rate limit on write paths so the demo backend can't be
// hammered. Health and reads are unrestricted. Disabled in tests so the
// supertest suite can exercise the full happy-path in one run.
const writeLimiter =
  env.NODE_ENV === "test"
    ? (req, _res, next) => next()
    : rateLimit({
        windowMs: 60 * 1000,
        limit: 60,
        standardHeaders: "draft-7",
        legacyHeaders: false,
      });

app.use("/api", writeLimiter, movieRoutes);
app.use("/api", writeLimiter, showtimeRoutes);
app.use("/api", writeLimiter, holdRoutes);
app.use("/api", writeLimiter, otpRoutes);
app.use("/api", writeLimiter, paymentRoutes);
app.use("/api", writeLimiter, bookingRoutes);

// 404 and error envelope.
app.use(notFound);
app.use(errorHandler);

module.exports = app;
