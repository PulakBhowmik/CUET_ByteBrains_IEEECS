const asyncHandler = require("../utils/asyncHandler");
const movieService = require("../services/movie.service");

const listMovies = asyncHandler(async (req, res) => {
  res.json(movieService.listMovies());
});

const getMovie = asyncHandler(async (req, res) => {
  res.json(movieService.getMovieById(req.params.id));
});

module.exports = { listMovies, getMovie };
