// Tiny wrapper so async controllers don't need try/catch noise.
// Usage: router.get('/x', asyncHandler(controller.x));

module.exports = function asyncHandler(fn) {
  return function (req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};