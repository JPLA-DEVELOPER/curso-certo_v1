ALTER TABLE ai_tasks ADD COLUMN started_at timestamptz;
CREATE TABLE exam_prompts (
  exam_id bigint PRIMARY KEY REFERENCES exams ON DELETE CASCADE,
  instructions text NOT NULL
);
