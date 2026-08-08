-- Insert Sample Movies
INSERT INTO movies (title, description, release_date, genre, duration_minutes, rating, poster_url, banner_url) VALUES
('Avengers: Secret Wars',
  'Earth''s mightiest heroes face their greatest threat yet — a multiversal collapse.',
  '2025-12-18', 'Action', 165, 8.9,
  'https://image.tmdb.org/t/p/w500/or06FN3Dka5tukK1e9DCIBMO2yC.jpg',
  'https://image.tmdb.org/t/p/original/or06FN3Dka5tukK1e9DCIBMO2yC.jpg'),
('Dune: Part Three',
  'Paul Atreides leads a holy war across the known universe.',
  '2026-03-20', 'Sci-Fi', 158, 8.7,
  'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
  'https://image.tmdb.org/t/p/original/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg'),
('Inception 2',
  'A new generation of dream architects are hunted by the dreamers.',
  '2026-06-10', 'Sci-Fi', 142, 8.4,
  'https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
  'https://image.tmdb.org/t/p/original/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg'),
('The Batman: Rebirth',
  'Gotham''s dark knight returns to dismantle the Penguin''s empire.',
  '2026-02-14', 'Action', 152, 8.5,
  'https://image.tmdb.org/t/p/w500/74xTEgt7R36Fpooo50r9T25onhq.jpg',
  'https://image.tmdb.org/t/p/original/74xTEgt7R36Fpooo50r9T25onhq.jpg'),
('Interstellar: Return',
  'Cooper returns to a galaxy on the brink of extinction.',
  '2026-09-30', 'Sci-Fi', 169, 9.0,
  'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
  'https://image.tmdb.org/t/p/original/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg'),
('Spirited Away 2',
  'Chihiro returns to the spirit world, now threatened by humans.',
  '2026-04-25', 'Animation', 125, 9.2,
  'https://image.tmdb.org/t/p/w500/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg',
  'https://image.tmdb.org/t/p/original/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg')
ON CONFLICT (id) DO NOTHING;

-- Insert Sample Theatres
INSERT INTO theatres (name, location) VALUES
('CUET Cinema', 'CUET Campus, Chattogram'),
('City Center Theater', 'Gulshan, Dhaka'),
('Star Cineplex', 'Banani, Dhaka')
ON CONFLICT DO NOTHING;

-- Insert Sample Showtimes (location defaults to the theatre's city)
INSERT INTO showtimes (movie_id, theatre_id, show_date, show_time, price, location) VALUES
(1, 1, '2026-08-09', '20:00:00', 500.00, 'Chattogram'), -- Spider-Man at CUET Cinema
(1, 2, '2026-08-09', '21:00:00', 600.00, 'Dhaka'),     -- Spider-Man at City Center
(2, 1, '2026-08-10', '18:30:00', 500.00, 'Chattogram'), -- Inception at CUET Cinema
(3, 3, '2026-08-11', '19:00:00', 550.00, 'Dhaka')       -- Dark Knight at Star Cineplex
ON CONFLICT DO NOTHING;

-- Insert Seats for each showtime (15 rows x 10 seats = 150 seats per show)
-- Showtime 1 (Spider-Man at CUET Cinema)
DO $$
DECLARE
  showtime_id INT := 1;
  row_char CHAR(1);
  seat_num INT;
BEGIN
  FOR row_char IN SELECT unnest(ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'])
  LOOP
    FOR seat_num IN 1..10
    LOOP
      INSERT INTO seats (showtime_id, row_number, seat_number) 
      VALUES (showtime_id, row_char, seat_num)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;
END $$;

-- Showtime 2 (Spider-Man at City Center)
DO $$
DECLARE
  showtime_id INT := 2;
  row_char CHAR(1);
  seat_num INT;
BEGIN
  FOR row_char IN SELECT unnest(ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'])
  LOOP
    FOR seat_num IN 1..10
    LOOP
      INSERT INTO seats (showtime_id, row_number, seat_number) 
      VALUES (showtime_id, row_char, seat_num)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;
END $$;

-- Showtime 3 (Inception at CUET Cinema)
DO $$
DECLARE
  showtime_id INT := 3;
  row_char CHAR(1);
  seat_num INT;
BEGIN
  FOR row_char IN SELECT unnest(ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'])
  LOOP
    FOR seat_num IN 1..10
    LOOP
      INSERT INTO seats (showtime_id, row_number, seat_number) 
      VALUES (showtime_id, row_char, seat_num)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;
END $$;

-- Showtime 4 (Dark Knight at Star Cineplex)
DO $$
DECLARE
  showtime_id INT := 4;
  row_char CHAR(1);
  seat_num INT;
BEGIN
  FOR row_char IN SELECT unnest(ARRAY['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'])
  LOOP
    FOR seat_num IN 1..10
    LOOP
      INSERT INTO seats (showtime_id, row_number, seat_number) 
      VALUES (showtime_id, row_char, seat_num)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;
END $$;

-- Initialize seat status for all seats
INSERT INTO seat_status (seat_id, status)
SELECT id, 'AVAILABLE' FROM seats
ON CONFLICT DO NOTHING;
