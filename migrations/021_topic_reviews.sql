CREATE TABLE topic_reviews (
  topic_id bigint PRIMARY KEY REFERENCES topics ON DELETE CASCADE,
  content_hash text NOT NULL,
  issues jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
