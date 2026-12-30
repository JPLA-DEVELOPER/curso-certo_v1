CREATE TABLE ai_blocks (
  account text NOT NULL,
  model text NOT NULL,
  until timestamptz NOT NULL,
  reason text NOT NULL,
  PRIMARY KEY (account, model)
);
