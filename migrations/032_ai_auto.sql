ALTER TABLE ai_tasks ADD COLUMN dismissed boolean NOT NULL DEFAULT false;
ALTER TABLE local_ai_jobs ADD COLUMN file bytea;
