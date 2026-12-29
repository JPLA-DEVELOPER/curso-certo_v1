CREATE TABLE refund_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL UNIQUE REFERENCES orders ON DELETE CASCADE,
  reason text, details text, improvement text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
