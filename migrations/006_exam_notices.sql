-- o disco do Render é apagado a cada deploy, por isso o PDF fica no banco
CREATE TABLE exam_notices (
  exam_id bigint PRIMARY KEY REFERENCES exams ON DELETE CASCADE,
  filename text NOT NULL,
  data bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
