-- 011: persistent chat mutes managed from the admin moderation dashboard (with Supabase RLS lockdown).

CREATE TABLE IF NOT EXISTS chat_mutes (
  session_id UUID PRIMARY KEY,
  player_name TEXT NOT NULL DEFAULT '',
  muted_until TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_mutes_until
  ON chat_mutes (muted_until DESC);

ALTER TABLE IF EXISTS chat_mutes ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE chat_mutes FROM %I', r);
    END IF;
  END LOOP;
END
$$;
