const express = require("express");
const ctrl = require("../controllers/otp.controller");

const router = express.Router();

router.post("/otp/send", ctrl.sendOtp);
router.post("/otp/verify", ctrl.verifyOtp);

module.exports = router;