const asyncHandler = require("../utils/asyncHandler");
const movieService = require("../services/movie.service");

const listMovies = asyncHandler(async (req, res) => {
  const movies = await movieService.listMovies();
  res.json(movies);
});

const getMovie = asyncHandler(async (req, res) => {
  const movie = await movieService.getMovieById(req.params.id);
  res.json(movie);
});

module.exports = { listMovies, getMovie };
