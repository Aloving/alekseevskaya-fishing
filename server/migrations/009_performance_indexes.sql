-- 009: performance indexes for catch log, species leaderboard records, personal bests, and session events

CREATE INDEX IF NOT EXISTS idx_waterbody_catch_log_session_outcome
  ON waterbody_catch_log (session_id, outcome);

CREATE INDEX IF NOT EXISTS idx_waterbody_catch_log_species_record
  ON waterbody_catch_log (species_id, weight_kg DESC, created_at ASC)
  WHERE outcome = 'caught';

CREATE INDEX IF NOT EXISTS idx_player_sessions_best_weight
  ON player_sessions (personal_best_weight_kg DESC)
  WHERE personal_best_weight_kg > 0;

CREATE INDEX IF NOT EXISTS idx_session_events_type_created
  ON session_events (event_type, created_at DESC);
