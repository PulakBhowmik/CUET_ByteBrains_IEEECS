// Single source of truth for HTTP-shaped errors. Controllers/services throw
// ApiError; errorHandler turns it into a JSON response the frontend already
// understands.

class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.success = false;
    if (details) this.details = details;
  }

  static badRequest(message, details) {
    return new ApiError(400, message, details);
  }
  static notFound(message, details) {
    return new ApiError(404, message, details);
  }
  static conflict(message, details) {
    return new ApiError(409, message, details);
  }
  static gone(message, details) {
    return new ApiError(410, message, details);
  }
  static internal(message, details) {
    return new ApiError(500, message, details);
  }
  static badGateway(message, details) {
    return new ApiError(502, message, details);
  }
}

module.exports = ApiError;