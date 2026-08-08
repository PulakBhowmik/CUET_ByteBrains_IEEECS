const express = require("express");
const ctrl = require("../controllers/booking.controller");

const router = express.Router();

router.get("/bookings/:ref", ctrl.getBooking);

module.exports = router;