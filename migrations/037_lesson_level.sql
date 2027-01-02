-- Nível de escolaridade da aula, para reaproveitar em concursos do mesmo nível
ALTER TABLE topics ADD COLUMN level text CHECK (level IN ('fundamental_incompleto', 'fundamental', 'medio', 'superior'));
