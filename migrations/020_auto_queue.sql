CREATE TABLE auto_queue (
  topic_id bigint PRIMARY KEY REFERENCES topics ON DELETE CASCADE,
  excerpt text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
