-- Alekseevskaya Fishing: admin privilege flag for player accounts

ALTER TABLE player_accounts
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;
