-- Estilo passa a ser uma instrução única: guarda cópia dos modelos antigos e limpa o texto deles
CREATE TABLE discipline_prompts_backup AS SELECT * FROM discipline_prompts;
UPDATE discipline_prompts SET instructions = '';
UPDATE generation_jobs SET instructions = NULL WHERE status IN ('pending', 'retry');
