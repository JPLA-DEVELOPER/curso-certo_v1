ALTER TABLE auto_queue
  ADD COLUMN check_coverage boolean NOT NULL DEFAULT true,
  ADD COLUMN approve boolean NOT NULL DEFAULT false,
  ADD COLUMN held boolean NOT NULL DEFAULT false,
  ADD COLUMN plan jsonb;
