const asyncHandler = require("../utils/asyncHandler");
const otpService = require("../services/otp.service");

const sendOtp = asyncHandler(async (req, res) => {
  const result = await otpService.sendOtp({ phone: req.body.phone });
  res.json(result);
});

const verifyOtp = asyncHandler(async (req, res) => {
  const result = await otpService.verifyOtp({
    phone: req.body.phone,
    code: req.body.code,
  });
  res.json(result);
});

module.exports = { sendOtp, verifyOtp };
