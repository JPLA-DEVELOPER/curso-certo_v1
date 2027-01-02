-- Nível de escolaridade do cargo: as aulas herdam quando não têm nível próprio
ALTER TABLE roles ADD COLUMN level text CHECK (level IN ('fundamental_incompleto', 'fundamental', 'medio', 'superior'));
