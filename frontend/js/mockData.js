// Mock data for the CinemaSeat frontend.
// Used ONLY by apiService.js when CONFIG.USE_MOCK_API === true.
// app.js must never import or read from this file directly.

const today = new Date();
const todayISO = today.toISOString().slice(0, 10);
const tomorrowISO = new Date(today.getTime() + 86400000)
  .toISOString()
  .slice(0, 10);

const SEAT_ROWS = ["A", "B", "C", "D", "E", "F", "G", "H"];
const SEATS_PER_ROW = 12;

function buildSeats(showtimeId, price) {
  const seats = [];
  for (const row of SEAT_ROWS) {
    for (let n = 1; n <= SEATS_PER_ROW; n++) {
      seats.push({
        id: `${showtimeId}_${row}${n}`,
        showtimeId: showtimeId,
        row: row,
        number: n,
        seatNumber: `${row}${n}`,
        price: price,
        status: "AVAILABLE",
        holdExpiresAt: null,
      });
    }
  }
  return seats;
}

// Pre-mark a few seats as HELD / BOOKED for a realistic look on first load.
// We intentionally sprinkle a handful per show so the legend is visible.
function applyDemoSeatStates(seats) {
  // Some pre-booked premium seats in the middle.
  seats.filter((s) => s.row === "E" && [7, 8, 9].includes(s.number))
    .forEach((s) => (s.status = "BOOKED"));
  seats.filter((s) => s.row === "D" && [5, 6].includes(s.number))
    .forEach((s) => (s.status = "BOOKED"));
  seats.filter((s) => s.row === "F" && [1, 2].includes(s.number))
    .forEach((s) => (s.status = "BOOKED"));

  // A couple of currently held seats (with an expiry so the mock
  // auto-expiration logic can be observed if the user waits).
  const expSoon = new Date(Date.now() + 30 * 1000).toISOString();
  const expLater = new Date(Date.now() + 4 * 60 * 1000).toISOString();
  seats.filter((s) => s.row === "C" && [4, 5].includes(s.number))
    .forEach((s) => {
      s.status = "HELD";
      s.holdExpiresAt = expSoon;
    });
  seats.filter((s) => s.row === "B" && [10].includes(s.number))
    .forEach((s) => {
      s.status = "HELD";
      s.holdExpiresAt = expLater;
    });

  return seats;
}

const theatres = [
  {
    id: "theatre_001",
    name: "Star Cineplex",
    location: "Chattogram",
  },
  {
    id: "theatre_002",
    name: "Silver Screen",
    location: "Chattogram",
  },
  {
    id: "theatre_003",
    name: "PVR Premium",
    location: "Dhaka",
  },
];

const movies = [
  {
    id: "movie_001",
    title: "Spider-Man: Brand New Day",
    genre: "Action, Adventure",
    duration: 135,
    rating: 8.6,
    poster:
      "https://images.unsplash.com/photo-1635805737707-575885ab0820?auto=format&fit=crop&w=600&q=80",
    banner:
      "https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=1600&q=80",
    description:
      "Peter Parker faces a new chapter of threats in New York while balancing his life as a hero and a friend.",
  },
  {
    id: "movie_002",
    title: "The Last Voyage",
    genre: "Sci-Fi, Drama",
    duration: 148,
    rating: 8.2,
    poster:
      "https://images.unsplash.com/photo-1518709268805-4e9042af2176?auto=format&fit=crop&w=600&q=80",
    banner:
      "https://images.unsplash.com/photo-1446776877081-d282a0f896e2?auto=format&fit=crop&w=1600&q=80",
    description:
      "A deep-space crew takes one final journey beyond the edge of the known universe to deliver a message home.",
  },
  {
    id: "movie_003",
    title: "Midnight Heist",
    genre: "Thriller, Crime",
    duration: 122,
    rating: 7.9,
    poster:
      "https://images.unsplash.com/photo-1485846234645-a62644f84728?auto=format&fit=crop&w=600&q=80",
    banner:
      "https://images.unsplash.com/photo-1478720568477-152d9b164e26?auto=format&fit=crop&w=1600&q=80",
    description:
      "A retired thief is pulled back in for one last job, but nothing about the plan goes according to script.",
  },
  {
    id: "movie_004",
    title: "Echoes of Tomorrow",
    genre: "Drama, Romance",
    duration: 118,
    rating: 8.1,
    poster:
      "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=600&q=80",
    banner:
      "https://images.unsplash.com/photo-1485095329183-d0797cdc5676?auto=format&fit=crop&w=1600&q=80",
    description:
      "Two strangers keep meeting across timelines and must decide whether destiny is something you choose.",
  },
  {
    id: "movie_005",
    title: "Crimson Horizon",
    genre: "Action, Sci-Fi",
    duration: 142,
    rating: 8.4,
    poster:
      "https://images.unsplash.com/photo-1542204165-65bf26472b9b?auto=format&fit=crop&w=600&q=80",
    banner:
      "https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=1600&q=80",
    description:
      "On a colonized Mars, a marshal uncovers a conspiracy that could reignite a war between Earth and the outer colonies.",
  },
  {
    id: "movie_006",
    title: "Laugh Out Loud",
    genre: "Comedy",
    duration: 105,
    rating: 7.4,
    poster:
      "https://images.unsplash.com/photo-1514306191717-452ec28c7814?auto=format&fit=crop&w=600&q=80",
    banner:
      "https://images.unsplash.com/photo-1502139214982-d0ad755818d8?auto=format&fit=crop&w=1600&q=80",
    description:
      "A struggling stand-up comedian accidentally becomes the voice of a viral political movement.",
  },
];

// Build showtimes for the next two days across the main local theatre.
const showtimes = [
  {
    id: "show_001",
    movieId: "movie_001",
    theatreId: "theatre_001",
    theatreName: "Star Cineplex",
    location: "Chattogram",
    date: todayISO,
    startTime: "10:30",
    price: 450,
  },
  {
    id: "show_002",
    movieId: "movie_001",
    theatreId: "theatre_001",
    theatreName: "Star Cineplex",
    location: "Chattogram",
    date: todayISO,
    startTime: "13:30",
    price: 450,
  },
  {
    id: "show_003",
    movieId: "movie_001",
    theatreId: "theatre_001",
    theatreName: "Star Cineplex",
    location: "Chattogram",
    date: todayISO,
    startTime: "19:30",
    price: 500,
  },
  {
    id: "show_004",
    movieId: "movie_002",
    theatreId: "theatre_002",
    theatreName: "Silver Screen",
    location: "Chattogram",
    date: todayISO,
    startTime: "16:00",
    price: 420,
  },
  {
    id: "show_005",
    movieId: "movie_002",
    theatreId: "theatre_002",
    theatreName: "Silver Screen",
    location: "Chattogram",
    date: tomorrowISO,
    startTime: "20:00",
    price: 460,
  },
  {
    id: "show_006",
    movieId: "movie_003",
    theatreId: "theatre_001",
    theatreName: "Star Cineplex",
    location: "Chattogram",
    date: todayISO,
    startTime: "21:30",
    price: 480,
  },
  {
    id: "show_007",
    movieId: "movie_004",
    theatreId: "theatre_002",
    theatreName: "Silver Screen",
    location: "Chattogram",
    date: todayISO,
    startTime: "18:00",
    price: 420,
  },
  {
    id: "show_008",
    movieId: "movie_005",
    theatreId: "theatre_001",
    theatreName: "Star Cineplex",
    location: "Chattogram",
    date: todayISO,
    startTime: "14:00",
    price: 450,
  },
  {
    id: "show_009",
    movieId: "movie_006",
    theatreId: "theatre_002",
    theatreName: "Silver Screen",
    location: "Chattogram",
    date: todayISO,
    startTime: "11:00",
    price: 380,
  },
];

// Per-showtime seat snapshots. We keep a map keyed by showtimeId so the mock
// layer can mutate HELD states across calls during the session.
const seatsByShowtime = {};
for (const show of showtimes) {
  seatsByShowtime[show.id] = applyDemoSeatStates(buildSeats(show.id, show.price));
}

// Mutable runtime state used by the mock layer to simulate the future backend.
const mockRuntime = {
  bookingCounter: 100,
};

const mockData = {
  movies: movies,
  theatres: theatres,
  showtimes: showtimes,
  seatsByShowtime: seatsByShowtime,
  runtime: mockRuntime,
};

// Expose a small helper to generate a booking reference consistent with the
// future backend response format ("BK001", "BK002", ...).
mockData.generateBookingRef = function () {
  mockRuntime.bookingCounter += 1;
  return "BK" + String(mockRuntime.bookingCounter).padStart(3, "0");
};