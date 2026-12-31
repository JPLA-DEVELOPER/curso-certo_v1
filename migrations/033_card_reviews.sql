CREATE TABLE card_reviews (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id bigint NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  card_key text NOT NULL,
  box int NOT NULL DEFAULT 0,
  due_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, topic_id, card_key)
);
