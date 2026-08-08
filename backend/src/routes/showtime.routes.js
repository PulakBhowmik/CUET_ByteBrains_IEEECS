const express = require("express");
const ctrl = require("../controllers/showtime.controller");

const router = express.Router();

// /api/movies/:movieId/showtimes and /api/showtimes/:showtimeId/seats
router.get("/movies/:movieId/showtimes", ctrl.listShowtimesByMovie);
router.get("/showtimes/:showtimeId/seats", ctrl.listSeatsForShowtime);

module.exports = router;