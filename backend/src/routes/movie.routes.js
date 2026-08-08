const express = require("express");
const ctrl = require("../controllers/movie.controller");

const router = express.Router();

router.get("/movies", ctrl.listMovies);
router.get("/movies/:id", ctrl.getMovie);

module.exports = router;