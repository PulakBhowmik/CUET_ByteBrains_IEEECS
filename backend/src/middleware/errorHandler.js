const ApiError = require("../utils/apiError");

// Always reply in the frontend-friendly envelope:
//   { success: false, message: "..." }
// Optional `details` is included when present.

module.exports = function errorHandler(err, req, res, next) {
  // eslint-disable-next-line no-unused-vars
  if (res.headersSent) return next(err);

  if (err instanceof ApiError) {
    return res.status(err.status).json({
      success: false,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // Mongoose-ish / express built-in shapes
  if (err && err.type === "entity.parse.failed") {
    return res
      .status(400)
      .json({ success: false, message: "Invalid JSON body" });
  }

  // eslint-disable-next-line no-console
  console.error("[unhandled]", err);
  return res
    .status(500)
    .json({ success: false, message: "Internal server error" });
};