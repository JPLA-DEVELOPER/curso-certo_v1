-- materiais da aula: arquivo no R2 (storage_key), arquivo pequeno no banco (data) ou vídeo do YouTube
CREATE TABLE lesson_files (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic_id bigint NOT NULL REFERENCES topics ON DELETE CASCADE,
  title text NOT NULL,
  mime text NOT NULL,
  storage_key text,
  data bytea,
  youtube_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_files_topic_idx ON lesson_files (topic_id, id);
