ALTER TABLE webhook_events RENAME COLUMN event_key TO event_id;
ALTER TABLE webhook_events RENAME COLUMN last_error TO error_message;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL; -- comprador ainda sem senha
ALTER TABLE roles ADD COLUMN valid_until timestamptz;
ALTER TABLE orders ADD COLUMN claim_hash text, ADD COLUMN pix_qr_base64 text;
ALTER TABLE entitlements ADD COLUMN source text NOT NULL DEFAULT 'manual', ADD COLUMN active boolean NOT NULL DEFAULT true;
