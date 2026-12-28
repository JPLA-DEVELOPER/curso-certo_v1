ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'student' CHECK (role IN ('student','admin')), ADD COLUMN blocked_at timestamptz;
ALTER TABLE entitlements ALTER COLUMN order_id DROP NOT NULL; -- liberação manual
ALTER TABLE topics ADD COLUMN source_note text, ADD COLUMN reviewed_at timestamptz;
ALTER TABLE generation_jobs DROP CONSTRAINT generation_jobs_status_check,
  ADD CONSTRAINT generation_jobs_status_check CHECK (status IN ('pending','retry','running','done','failed')),
  ADD COLUMN topic_id bigint REFERENCES topics ON DELETE CASCADE, ADD COLUMN source_text text, ADD COLUMN source_hash text;
DROP INDEX jobs_claim_idx;
CREATE INDEX jobs_claim_idx ON generation_jobs (next_run_at, id) WHERE status IN ('pending','retry');
CREATE TABLE generated_content (cache_key text PRIMARY KEY, content jsonb NOT NULL, model text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE worker_state (key text PRIMARY KEY, next_call_at timestamptz NOT NULL DEFAULT 'epoch');
INSERT INTO worker_state (key) VALUES ('gemini');
CREATE TABLE admin_audit (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, admin_id bigint NOT NULL REFERENCES users, action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
