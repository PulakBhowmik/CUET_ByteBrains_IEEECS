const asyncHandler = require("../utils/asyncHandler");
const showtimeService = require("../services/showtime.service");
const holdService = require("../services/hold.service");

const listShowtimesByMovie = asyncHandler(async (req, res) => {
  const showtimes = await showtimeService.listShowtimesByMovie(req.params.movieId);
  res.json(showtimes);
});

const listSeatsForShowtime = asyncHandler(async (req, res) => {
  res.json(holdService.listSeatsForShowtime(req.params.showtimeId));
});

module.exports = { listShowtimesByMovie, listSeatsForShowtime };
