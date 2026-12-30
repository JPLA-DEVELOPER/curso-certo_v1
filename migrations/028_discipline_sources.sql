ALTER TABLE lesson_sources ALTER COLUMN topic_id DROP NOT NULL;
ALTER TABLE lesson_sources ADD COLUMN discipline text;
ALTER TABLE lesson_sources ADD CONSTRAINT lesson_sources_owner CHECK ((topic_id IS NULL) <> (discipline IS NULL));
CREATE INDEX lesson_sources_discipline_idx ON lesson_sources (discipline);
