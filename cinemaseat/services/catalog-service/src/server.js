require("dotenv").config();

const express = require("express");
const db = require("./db");

const app = express();

app.use(express.json());

const PORT =
    process.env.PORT || 3001;

app.get("/health", (req, res) => {
    res.status(200).json({
        service: "catalog",
        status: "ok"
    });
});

app.get("/movies", async (req, res) => {

    const result =
        await db.query(`
            SELECT *
            FROM catalog.movies
            ORDER BY id
        `);

    res.json(result.rows);
});

app.get(
"/movies/:movieId/showtimes",
async (req, res) => {

    const result =
        await db.query(`
            SELECT
                s.id,
                s.starts_at,
                t.name AS theatre
            FROM catalog.showtimes s

            JOIN catalog.theatres t
              ON t.id =
                 s.theatre_id

            WHERE s.movie_id = $1
        `, [
            req.params.movieId
        ]);

    res.json(result.rows);
});

app.listen(PORT, () => {
    console.log(
      `Catalog Service running on ${PORT}`
    );
});