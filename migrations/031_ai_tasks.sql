CREATE TABLE ai_tasks (
  id bigserial PRIMARY KEY,
  kind text NOT NULL,
  label text NOT NULL,
  topic_id bigint,
  status text NOT NULL DEFAULT 'queued',
  level text,
  message text,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
