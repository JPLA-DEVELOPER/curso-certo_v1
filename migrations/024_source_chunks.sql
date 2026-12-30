CREATE TABLE source_chunks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id bigint NOT NULL REFERENCES lesson_sources ON DELETE CASCADE,
  page int,
  content text NOT NULL
);
CREATE INDEX source_chunks_source_idx ON source_chunks (source_id);
ALTER TABLE topics ADD COLUMN citations_json jsonb;
