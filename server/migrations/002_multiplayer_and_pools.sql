-- Alekseevskaya Fishing: multiplayer presence, painless local accounts, chat, network log, and shared waterbody fish pools

CREATE TABLE IF NOT EXISTS player_accounts (
  account_id UUID PRIMARY KEY,
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE player_sessions
  ADD COLUMN IF NOT EXISTS auth_token TEXT NULL,
  ADD COLUMN IF NOT EXISTS is_registered BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS screen TEXT NOT NULL DEFAULT 'menu',
  ADD COLUMN IF NOT EXISTS rod_phase TEXT NOT NULL DEFAULT 'idle';

CREATE INDEX IF NOT EXISTS idx_player_sessions_auth_token
  ON player_sessions (auth_token)
  WHERE auth_token IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_player_sessions_account_id
  ON player_sessions (account_id)
  WHERE account_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGSERIAL PRIMARY KEY,
  session_id UUID NOT NULL,
  account_id UUID NULL,
  player_name TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'global',
  node_id TEXT NOT NULL DEFAULT 'spot_buzuluk_bridge',
  sim_hour REAL NOT NULL DEFAULT 5.5,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_created
  ON chat_messages (created_at DESC);

CREATE TABLE IF NOT EXISTS network_events (
  id BIGSERIAL PRIMARY KEY,
  session_id UUID NOT NULL,
  player_name TEXT NOT NULL,
  event_kind TEXT NOT NULL,
  node_id TEXT NOT NULL DEFAULT 'spot_buzuluk_bridge',
  waterbody_id TEXT NULL,
  species_id TEXT NULL,
  weight_kg REAL NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_network_events_created
  ON network_events (created_at DESC);

CREATE TABLE IF NOT EXISTS waterbody_pools (
  waterbody_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sim_day REAL NOT NULL DEFAULT 1,
  area_ha REAL NOT NULL,
  carrying_capacity_kg_ha REAL NOT NULL,
  spawning_quality REAL NOT NULL DEFAULT 1,
  npc_fishing_pressure REAL NOT NULL DEFAULT 0.1,
  initial_biomass_kg REAL NOT NULL DEFAULT 0,
  cohorts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tracked_fish_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_caught_count INTEGER NOT NULL DEFAULT 0,
  total_caught_kg REAL NOT NULL DEFAULT 0,
  total_released_count INTEGER NOT NULL DEFAULT 0,
  next_entity_seq INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS waterbody_catch_log (
  id BIGSERIAL PRIMARY KEY,
  waterbody_id TEXT NOT NULL REFERENCES waterbody_pools(waterbody_id) ON DELETE CASCADE,
  session_id UUID NOT NULL,
  player_name TEXT NOT NULL,
  species_id TEXT NOT NULL,
  weight_kg REAL NOT NULL,
  outcome TEXT NOT NULL,
  tracked_fish_id TEXT NULL,
  biomass_before_kg REAL NOT NULL,
  biomass_after_kg REAL NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_waterbody_catch_log_created
  ON waterbody_catch_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_waterbody_catch_log_wb
  ON waterbody_catch_log (waterbody_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_waterbody_catch_log_outcome_weight
  ON waterbody_catch_log (outcome, weight_kg DESC);
