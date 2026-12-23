-- Per-location composite indexes for fast location-scoped chat and network event log queries

CREATE INDEX IF NOT EXISTS idx_chat_messages_node_created
  ON chat_messages (node_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_network_events_node_created
  ON network_events (node_id, created_at DESC);
