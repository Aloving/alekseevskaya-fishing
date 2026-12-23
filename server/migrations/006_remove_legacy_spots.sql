-- Migrate default node_id and existing sessions off locked "coming soon" spots (bridge, Tsaplino, Mokhovets)

ALTER TABLE player_sessions
  ALTER COLUMN current_node_id SET DEFAULT 'spot_chiganak';

ALTER TABLE chat_messages
  ALTER COLUMN node_id SET DEFAULT 'spot_chiganak';

ALTER TABLE network_events
  ALTER COLUMN node_id SET DEFAULT 'spot_chiganak';

UPDATE player_sessions
  SET current_node_id = 'spot_chiganak'
  WHERE current_node_id IN ('spot_buzuluk_bridge', 'spot_tsaplino_lake', 'spot_mokhovets_deep');
