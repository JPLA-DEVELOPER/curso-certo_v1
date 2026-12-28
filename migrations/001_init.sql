CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  name text,
  review_interval_days int NOT NULL DEFAULT 7 CHECK (review_interval_days BETWEEN 1 AND 365),
  daily_review_limit int NOT NULL DEFAULT 30 CHECK (daily_review_limit BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));

CREATE TABLE exams (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  city text NOT NULL,
  state char(2) NOT NULL,
  board text,
  exam_date date,
  published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exams_catalog_idx ON exams (state, exam_date) WHERE published;

CREATE TABLE roles (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  exam_id bigint NOT NULL REFERENCES exams ON DELETE CASCADE,
  slug text NOT NULL,
  title text NOT NULL,
  price_cents int NOT NULL CHECK (price_cents > 0),
  UNIQUE (exam_id, slug),
  UNIQUE (id, exam_id)
);

-- role_id nulo = tópico comum a todos os cargos do concurso
CREATE TABLE topics (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  exam_id bigint NOT NULL REFERENCES exams ON DELETE CASCADE,
  role_id bigint,
  discipline text NOT NULL,
  slug text NOT NULL,
  title text NOT NULL,
  num text,
  content_md text,
  published boolean NOT NULL DEFAULT false,
  FOREIGN KEY (role_id, exam_id) REFERENCES roles (id, exam_id) ON DELETE CASCADE,
  UNIQUE NULLS NOT DISTINCT (exam_id, role_id, slug)
);

CREATE TABLE questions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic_id bigint NOT NULL REFERENCES topics ON DELETE CASCADE,
  num int NOT NULL,
  kind text NOT NULL CHECK (kind IN ('certo_errado', 'multipla_escolha')),
  statement text NOT NULL,
  options jsonb,
  answer text NOT NULL CHECK (answer IN ('A', 'B', 'C', 'D', 'E')),
  comment text,
  CHECK ((kind = 'multipla_escolha') = (options IS NOT NULL)),
  UNIQUE (topic_id, num)
);

CREATE TABLE user_topic_progress (
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  topic_id bigint NOT NULL REFERENCES topics ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'em_andamento', 'concluido')),
  summary_html text,
  summary_reviewed_on date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, topic_id)
);

CREATE TABLE question_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  question_id bigint NOT NULL REFERENCES questions ON DELETE CASCADE,
  answer text NOT NULL CHECK (answer IN ('A', 'B', 'C', 'D', 'E')),
  correct boolean NOT NULL,
  confidence text NOT NULL CHECK (confidence IN ('certeza', 'duvida', 'chute')),
  client_id uuid NOT NULL, -- idempotência para sincronização offline
  review_due_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, client_id)
);
CREATE INDEX attempts_latest_idx ON question_attempts (user_id, question_id, id DESC);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id bigint NOT NULL REFERENCES users,
  role_id bigint NOT NULL REFERENCES roles,
  amount_cents int NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'cancelled', 'refunded')),
  mp_payment_id text UNIQUE,
  pix_qr_code text,
  expires_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_user_idx ON orders (user_id, created_at DESC);
CREATE UNIQUE INDEX orders_one_pending_uq ON orders (user_id, role_id) WHERE status = 'pending';

CREATE TABLE entitlements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  role_id bigint NOT NULL REFERENCES roles,
  order_id uuid NOT NULL UNIQUE REFERENCES orders,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (user_id, role_id)
);

CREATE TABLE webhook_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  provider text NOT NULL,
  event_key text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  last_error text,
  UNIQUE (provider, event_key)
);

CREATE TABLE generation_jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  exam_id bigint NOT NULL REFERENCES exams ON DELETE CASCADE,
  role_id bigint REFERENCES roles ON DELETE CASCADE,
  topic_slug text NOT NULL,
  cache_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5,
  locked_at timestamptz,
  next_run_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_claim_idx ON generation_jobs (next_run_at, id) WHERE status = 'pending';
CREATE INDEX jobs_stale_idx ON generation_jobs (locked_at) WHERE status = 'running';

CREATE TABLE rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  hits int NOT NULL DEFAULT 1,
  PRIMARY KEY (key, window_start)
);
