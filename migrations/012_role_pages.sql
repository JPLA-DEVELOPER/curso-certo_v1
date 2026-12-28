CREATE TABLE role_pages (role_id bigint PRIMARY KEY REFERENCES roles ON DELETE CASCADE, content jsonb NOT NULL, published boolean NOT NULL DEFAULT false);
