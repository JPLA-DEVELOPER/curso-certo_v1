-- imagens que o aluno coloca no próprio resumo
CREATE TABLE summary_images (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  topic_id bigint NOT NULL REFERENCES topics ON DELETE CASCADE,
  mime text NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX summary_images_owner_idx ON summary_images (user_id, topic_id);
-- marcações do aluno no edital verticalizado
CREATE TABLE syllabus_marks (
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  role_id bigint NOT NULL REFERENCES roles ON DELETE CASCADE,
  marks jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);
