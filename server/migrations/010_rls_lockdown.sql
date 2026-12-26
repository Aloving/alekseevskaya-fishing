-- Defense-in-depth for Supabase (and any Postgres exposing `public` via PostgREST):
-- All tables are backend-only (accessed exclusively by the Node.js server over direct Postgres).
-- Enabling RLS with no client policies + revoking grants from `anon`/`authenticated` ensures
-- nothing (especially `player_accounts.password_hash` and `player_sessions.auth_token`) can ever
-- be read or modified via Supabase's Data API.

ALTER TABLE IF EXISTS schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS player_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS session_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS player_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS network_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS waterbody_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS waterbody_catch_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS economy_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS activity_minute_samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS player_updates ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE schema_migrations, player_sessions, session_events, player_accounts, chat_messages, network_events, waterbody_pools, waterbody_catch_log, economy_transactions, activity_minute_samples, player_updates FROM %I',
        r
      );
      EXECUTE format(
        'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I',
        r
      );
    END IF;
  END LOOP;
END
$$;
