-- Insert Sample Movies
INSERT INTO movies (title, description, release_date) VALUES
('Spider-Man: Brand New Day', 'The latest Spider-Man adventure', '2026-08-09'),
('Inception', 'A mind-bending thriller', '2026-08-10'),
('The Dark Knight', 'Batman returns', '2026-08-11')
ON CONFLICT DO NOTHING;

-- Insert Sample Theatres
INSERT INTO theatres (name, location) VALUES
('CUET Cinema', 'CUET Campus, Chattogram'),
('City Center Theater', 'Gulshan, Dhaka'),
('Star Cineplex', 'Banani, Dhaka')
ON CONFLICT DO NOTHING;

-- Insert Sample Showtimes
INSERT INTO showtimes (movie_id, theatre_id, show_date, show_time, price) VALUES
(1, 1, '2026-08-09', '20:00:00', 500.00), -- Spider-Man at CUET Cinema
(1, 2, '2026-08-09', '21:00:00', 600.00), -- Spider-Man at City Center
(2, 1, '2026-08-10', '18:30:00', 500.00), -- Inception at CUET Cinema
(3, 3, '2026-08-11', '19:00:00', 550.00)  -- Dark Knight at Star Cineplex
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
