-- Alekseevskaya Fishing: anonymous browser sessions & analytics schema (PostgreSQL)
-- Prepared for future accounts (account_id) and browser extension sync (source).

CREATE TABLE IF NOT EXISTS player_sessions (
  session_id UUID PRIMARY KEY,
  account_id TEXT NULL,
  source TEXT NOT NULL DEFAULT 'browser',

  player_name TEXT NOT NULL DEFAULT 'Рыбак',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  visits_count INTEGER NOT NULL DEFAULT 1,
  play_seconds INTEGER NOT NULL DEFAULT 0,

  money INTEGER NOT NULL DEFAULT 350,
  sim_day INTEGER NOT NULL DEFAULT 1,
  sim_hour REAL NOT NULL DEFAULT 5.5,
  current_node_id TEXT NOT NULL DEFAULT 'spot_buzuluk_bridge',
  total_caught_count INTEGER NOT NULL DEFAULT 0,
  keepnet_count INTEGER NOT NULL DEFAULT 0,
  personal_best_weight_kg REAL NOT NULL DEFAULT 0,
  personal_best_species_id TEXT NULL,
  save_version INTEGER NOT NULL DEFAULT 1,

  state_json JSONB NULL,
  state_updated_at TIMESTAMPTZ NULL,

  user_agent TEXT NULL,
  locale TEXT NULL,
  referrer TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_player_sessions_last_seen
  ON player_sessions (last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_player_sessions_created_at
  ON player_sessions (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_player_sessions_progress
  ON player_sessions (total_caught_count DESC, personal_best_weight_kg DESC);

CREATE TABLE IF NOT EXISTS session_events (
  id BIGSERIAL PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES player_sessions(session_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NULL
);

CREATE INDEX IF NOT EXISTS idx_session_events_session_created
  ON session_events (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_session_events_created
  ON session_events (created_at DESC);
