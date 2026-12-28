CREATE TABLE discipline_prompts (
  discipline text PRIMARY KEY,
  instructions text NOT NULL,
  color text NOT NULL DEFAULT '#007a52',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE lesson_sources (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic_id bigint NOT NULL REFERENCES topics ON DELETE CASCADE,
  title text NOT NULL,
  url text,
  mime text NOT NULL CHECK (mime IN ('text/plain', 'application/pdf')),
  data bytea,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE generation_jobs ADD COLUMN instructions text;
