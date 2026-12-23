-- Alekseevskaya Fishing: server-authoritative economy state, per-session secrets, and transaction ledger

ALTER TABLE player_sessions
  ADD COLUMN IF NOT EXISTS economy_json JSONB NULL,
  ADD COLUMN IF NOT EXISTS session_secret TEXT NULL;

CREATE TABLE IF NOT EXISTS economy_transactions (
  id BIGSERIAL PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES player_sessions(session_id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL,
  money_delta INTEGER NOT NULL DEFAULT 0,
  money_after INTEGER NOT NULL,
  item_id TEXT NULL,
  category TEXT NULL,
  details JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_economy_transactions_session_created
  ON economy_transactions (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_economy_transactions_created
  ON economy_transactions (created_at DESC);
