CREATE TABLE exam_images (exam_id bigint PRIMARY KEY REFERENCES exams ON DELETE CASCADE, mime text NOT NULL, data bytea NOT NULL);
CREATE TABLE exam_pages (exam_id bigint PRIMARY KEY REFERENCES exams ON DELETE CASCADE, content jsonb NOT NULL, published boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now());
