const express = require("express");
const ctrl = require("../controllers/payment.controller");

const router = express.Router();

router.post("/payments", ctrl.startPayment);
router.post("/payments/callback", ctrl.handleCallback);

module.exports = router;