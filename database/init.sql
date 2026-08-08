-- Movies Table
CREATE TABLE IF NOT EXISTS movies (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  release_date DATE,
  -- demo/display metadata (not strictly required for the booking flow
  -- but the frontend renders them so we keep them in the schema)
  genre VARCHAR(64),
  duration_minutes INTEGER,
  rating NUMERIC(3, 1),
  poster_url TEXT,
  banner_url TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Theatres Table
CREATE TABLE IF NOT EXISTS theatres (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  location VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Showtimes Table
CREATE TABLE IF NOT EXISTS showtimes (
  id SERIAL PRIMARY KEY,
  movie_id INTEGER NOT NULL,
  theatre_id INTEGER NOT NULL,
  show_date DATE NOT NULL,
  show_time TIME NOT NULL,
  -- demo/display metadata
  price NUMERIC(10, 2) DEFAULT 350.00,
  location VARCHAR(120),
  -- start_time is computed in the API layer to avoid GENERATED column
  -- immutability issues across PostgreSQL versions.
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (movie_id) REFERENCES movies(id),
  FOREIGN KEY (theatre_id) REFERENCES theatres(id)
);

-- Seats Table
CREATE TABLE IF NOT EXISTS seats (
  id SERIAL PRIMARY KEY,
  showtime_id INTEGER NOT NULL,
  row_number CHAR(1) NOT NULL,
  seat_number INTEGER NOT NULL,
  category VARCHAR(50), -- Added category for seats
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (showtime_id) REFERENCES showtimes(id) ON DELETE CASCADE,
  UNIQUE(showtime_id, row_number, seat_number)
);

-- Seat Status Table (for tracking hold/booked state)
CREATE TABLE IF NOT EXISTS seat_status (
  id SERIAL PRIMARY KEY,
  seat_id INTEGER NOT NULL UNIQUE,
  status VARCHAR(50) DEFAULT 'AVAILABLE', -- AVAILABLE, HELD, BOOKED
  held_by VARCHAR(255),
  held_at TIMESTAMP,
  hold_expires_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (seat_id) REFERENCES seats(id) ON DELETE CASCADE
);

-- Bookings Table
CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  booking_ref VARCHAR(50) NOT NULL UNIQUE,
  user_id VARCHAR(255) NOT NULL,
  phone VARCHAR(20),
  seat_id INTEGER NOT NULL,
  status VARCHAR(50) DEFAULT 'PENDING', -- PENDING, CONFIRMED, CANCELLED
  payment_status VARCHAR(50) DEFAULT 'UNPAID', -- UNPAID, PAID, FAILED, REFUNDED
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  confirmed_at TIMESTAMP,
  FOREIGN KEY (seat_id) REFERENCES seats(id)
);

-- Payments Table
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  payment_id VARCHAR(50) NOT NULL UNIQUE,
  booking_ref VARCHAR(50) NOT NULL,
  method VARCHAR(50),
  phone VARCHAR(20),
  amount NUMERIC(10, 2),
  status VARCHAR(50) DEFAULT 'PENDING', -- PENDING, SUCCESS, FAILED, REFUNDED
  idempotency_key VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_ref) REFERENCES bookings(booking_ref)
);

-- OTP Table
CREATE TABLE IF NOT EXISTS otps (
  id SERIAL PRIMARY KEY,
  ref VARCHAR(50) NOT NULL UNIQUE,
  phone VARCHAR(20) NOT NULL,
  code VARCHAR(6),
  status VARCHAR(50) DEFAULT 'PENDING', -- PENDING, VERIFIED, EXPIRED
  attempts INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  verified_at TIMESTAMP,
  expires_at TIMESTAMP DEFAULT (CURRENT_TIMESTAMP + INTERVAL '10 minutes')
);

-- Event Deduplication Table (for handling duplicate callbacks)
CREATE TABLE IF NOT EXISTS processed_events (
  event_id VARCHAR(255) PRIMARY KEY,
  event_type VARCHAR(50), -- PAYMENT, OTP
  payment_id VARCHAR(255),
  booking_ref VARCHAR(50),
  status VARCHAR(50),
  processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
