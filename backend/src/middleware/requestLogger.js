// Lightweight per-request logger. Format: METHOD path -> status (NNms).
// No external dep, no body dumping.

module.exports = function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on("finish", function () {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    // eslint-disable-next-line no-console
    console.log(
      `${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms.toFixed(1)}ms)`
    );
  });
  next();
};