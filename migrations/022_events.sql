CREATE TABLE events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL,
  path text NOT NULL,
  ref text,
  role_id bigint,
  visitor text NOT NULL,
  user_id bigint REFERENCES users ON DELETE SET NULL,
  source text, medium text, campaign text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_created_idx ON events (created_at);
CREATE INDEX events_visitor_idx ON events (visitor);
