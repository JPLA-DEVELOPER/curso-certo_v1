CREATE TABLE landing_prompts (
  role_id bigint PRIMARY KEY REFERENCES roles ON DELETE CASCADE,
  instructions text NOT NULL
);
