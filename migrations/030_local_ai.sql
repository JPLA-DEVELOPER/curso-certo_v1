CREATE TABLE local_ai_jobs (
  id bigserial PRIMARY KEY,
  task text NOT NULL,
  prompt text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  result text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
