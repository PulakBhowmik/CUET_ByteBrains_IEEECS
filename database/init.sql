-- Movies Table
CREATE TABLE IF NOT EXISTS movies (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  release_date DATE,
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
  price DECIMAL(10, 2) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (movie_id) REFERENCES movies(id),
  FOREIGN KEY (theatre_id) REFERENCES theatres(id),
  UNIQUE(movie_id, theatre_id, show_date, show_time)
);

-- Seats Table
CREATE TABLE IF NOT EXISTS seats (
  id SERIAL PRIMARY KEY,
  showtime_id INTEGER NOT NULL,
  row_number CHAR(1) NOT NULL,
  seat_number INTEGER NOT NULL,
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
  showtime_id INTEGER NOT NULL,
  seat_id INTEGER NOT NULL,
  status VARCHAR(50) DEFAULT 'PENDING', -- PENDING, CONFIRMED, CANCELLED
  payment_status VARCHAR(50) DEFAULT 'UNPAID', -- UNPAID, PAID, REFUNDED
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  confirmed_at TIMESTAMP,
  FOREIGN KEY (showtime_id) REFERENCES showtimes(id),
  FOREIGN KEY (seat_id) REFERENCES seats(id)
);

-- Payments Table
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  payment_id VARCHAR(255) NOT NULL UNIQUE,
  booking_id INTEGER,
  booking_ref VARCHAR(50),
  amount DECIMAL(10, 2) NOT NULL,
  currency VARCHAR(10) DEFAULT 'BDT',
  status VARCHAR(50) DEFAULT 'PENDING', -- PENDING, SUCCEEDED, FAILED, REFUNDED
  event_id VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id),
  UNIQUE(payment_id)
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
