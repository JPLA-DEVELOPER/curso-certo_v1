-- ordem da aula dentro da disciplina e data da primeira publicação
ALTER TABLE topics ADD COLUMN position int, ADD COLUMN published_at timestamptz;
UPDATE topics t SET position = x.n FROM (SELECT id, row_number() OVER (PARTITION BY exam_id, discipline ORDER BY id)::int AS n FROM topics) x WHERE x.id = t.id;
-- aulas já publicadas: a melhor data disponível é a da última revisão
UPDATE topics SET published_at = reviewed_at WHERE published;

CREATE FUNCTION topics_defaults() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.position IS NULL THEN
    SELECT COALESCE(MAX(position), 0) + 1 INTO NEW.position FROM topics WHERE exam_id = NEW.exam_id AND discipline = NEW.discipline;
  END IF;
  IF NEW.published AND NEW.published_at IS NULL THEN NEW.published_at := now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER topics_defaults BEFORE INSERT ON topics FOR EACH ROW EXECUTE FUNCTION topics_defaults();
-- na atualização só conta a passagem de rascunho para publicada
CREATE FUNCTION topics_published() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.published AND NOT OLD.published AND NEW.published_at IS NULL THEN NEW.published_at := now(); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER topics_published BEFORE UPDATE ON topics FOR EACH ROW EXECUTE FUNCTION topics_published();
