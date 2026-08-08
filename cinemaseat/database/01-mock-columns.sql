-- PART 65: per-job mock-mode/force columns so the worker can forward
-- X-Mock-Mode / X-Mock-Force headers from /pay → gateway /charge.
ALTER TABLE checkout.payment_jobs
    ADD COLUMN IF NOT EXISTS mock_mode  VARCHAR(20),
    ADD COLUMN IF NOT EXISTS mock_force VARCHAR(20);
