const asyncHandler = require("../utils/asyncHandler");
const holdService = require("../services/hold.service");

// POST /api/holds  — must return 201 on success.
const createHold = asyncHandler(async (req, res) => {
  const result = holdService.holdSeat({
    showtimeId: req.body.showtimeId,
    seatId: req.body.seatId,
    phone: req.body.phone,
  });
  res.status(201).json({ success: true, ...result });
});

module.exports = { createHold };
