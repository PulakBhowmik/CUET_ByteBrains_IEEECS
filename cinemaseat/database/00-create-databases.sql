-- Schemas
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE SCHEMA IF NOT EXISTS booking;
CREATE SCHEMA IF NOT EXISTS checkout;

-- Catalog: movies, theatres, showtimes
CREATE TABLE catalog.movies (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL
);

CREATE TABLE catalog.theatres (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL
);

CREATE TABLE catalog.showtimes (
    id SERIAL PRIMARY KEY,
    movie_id INTEGER NOT NULL,
    theatre_id INTEGER NOT NULL,
    starts_at TIMESTAMP NOT NULL
);

INSERT INTO catalog.movies(title)
VALUES
    ('Spider-Man: Brand New Day'),
    ('Mission: Skyline'),
    ('Midnight Circuit');

INSERT INTO catalog.theatres(name)
VALUES
    ('Cinema Hall 1'),
    ('Cinema Hall 2');

INSERT INTO catalog.showtimes(movie_id, theatre_id, starts_at)
VALUES
    (1, 1, NOW() + INTERVAL '1 day'),
    (1, 1, NOW() + INTERVAL '1 day' + INTERVAL '3 hours'),
    (2, 2, NOW() + INTERVAL '12 hours'),
    (3, 2, NOW() + INTERVAL '2 days');

-- Booking: seats, show_seats, bookings, processed payment events
CREATE TABLE booking.seats (
    id SERIAL PRIMARY KEY,
    seat_code VARCHAR(20) NOT NULL
);

INSERT INTO booking.seats(seat_code) VALUES
    ('F10'), ('F11'), ('F12'), ('F13'), ('F14'),
    ('G10'), ('G11'), ('G12'), ('G13'), ('G14'),
    ('H10'), ('H11'), ('H12'), ('H13'), ('H14'),
    ('I10'), ('I11'), ('I12'), ('I13'), ('I14');

CREATE TABLE booking.show_seats (
    id SERIAL PRIMARY KEY,
    show_id INTEGER NOT NULL,
    seat_id INTEGER NOT NULL,
    price INTEGER NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    hold_token UUID,
    hold_expires_at TIMESTAMP,
    booking_id UUID,
    UNIQUE(show_id, seat_id)
);

INSERT INTO booking.show_seats(show_id, seat_id, price)
SELECT 1, id, 450 FROM booking.seats;

INSERT INTO booking.show_seats(show_id, seat_id, price)
SELECT 2, id, 500 FROM booking.seats
ON CONFLICT (show_id, seat_id) DO NOTHING;

INSERT INTO booking.show_seats(show_id, seat_id, price)
SELECT 3, id, 399 FROM booking.seats
ON CONFLICT (show_id, seat_id) DO NOTHING;

INSERT INTO booking.show_seats(show_id, seat_id, price)
SELECT 4, id, 550 FROM booking.seats
ON CONFLICT (show_id, seat_id) DO NOTHING;

CREATE TABLE booking.bookings (
    id UUID PRIMARY KEY,
    booking_ref VARCHAR(100) UNIQUE NOT NULL,
    show_seat_id INTEGER REFERENCES booking.show_seats(id),
    status VARCHAR(30) NOT NULL DEFAULT 'HELD',
    amount INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE booking.processed_payment_events (
    event_id VARCHAR(100) PRIMARY KEY,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Checkout: payments, payment_jobs, webhook_events
CREATE TABLE checkout.payments (
    id SERIAL PRIMARY KEY,
    booking_ref VARCHAR(100) UNIQUE NOT NULL,
    gateway_payment_id VARCHAR(100),
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE checkout.payment_jobs (
    id SERIAL PRIMARY KEY,
    booking_ref VARCHAR(100) UNIQUE NOT NULL,
    amount INTEGER NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    attempts INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE checkout.webhook_events (
    event_id VARCHAR(100) PRIMARY KEY,
    created_at TIMESTAMP DEFAULT NOW()
);