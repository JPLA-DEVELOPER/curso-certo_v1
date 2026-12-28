ALTER TABLE exams ADD COLUMN notice_number text, ADD COLUMN notice_url text;
ALTER TABLE topics ADD COLUMN is_free_sample boolean NOT NULL DEFAULT false;
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE user_question_state (
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  question_id bigint NOT NULL REFERENCES questions ON DELETE CASCADE,
  in_error_book boolean NOT NULL DEFAULT false,
  last_correct boolean NOT NULL,
  wrong_count int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, question_id)
);
CREATE INDEX error_book_idx ON user_question_state (user_id, updated_at DESC) WHERE in_error_book;
