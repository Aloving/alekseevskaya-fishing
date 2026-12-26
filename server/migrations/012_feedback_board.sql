-- 012: Co-creation Feedback Board (/board) with admin approval gate before dev/agent execution.
CREATE TABLE IF NOT EXISTS feedback_board_items (
  id BIGSERIAL PRIMARY KEY,
  author TEXT NOT NULL DEFAULT 'Гость',
  category TEXT NOT NULL DEFAULT 'idea',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  admin_note TEXT NOT NULL DEFAULT '',
  approved_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feedback_board_created
  ON feedback_board_items (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_feedback_board_status_created
  ON feedback_board_items (status, created_at DESC, id DESC);

ALTER TABLE feedback_board_items ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE feedback_board_items FROM %I', r);
      EXECUTE format('REVOKE ALL ON SEQUENCE feedback_board_items_id_seq FROM %I', r);
    END IF;
  END LOOP;
END
$$;
