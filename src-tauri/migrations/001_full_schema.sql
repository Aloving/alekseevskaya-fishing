-- Local Fishing: полная схема SQLite (инвентарь, магазин, ежедневный набор, экосистема, 2D-карта, кемпинг и домик)

CREATE TABLE IF NOT EXISTS player_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL DEFAULT 'Рыбак',
  money INTEGER NOT NULL DEFAULT 350,
  hunger REAL NOT NULL DEFAULT 100.0,        -- 0..100
  energy REAL NOT NULL DEFAULT 100.0,        -- 0..100
  current_node_id TEXT NOT NULL DEFAULT 'home_cabin',
  sim_day INTEGER NOT NULL DEFAULT 1,
  sim_hour REAL NOT NULL DEFAULT 5.5,        -- 0..24
  last_daily_kit_day INTEGER NOT NULL DEFAULT 0,
  last_daily_kit_real_date TEXT              -- Опциональная привязка к реальной дате YYYY-MM-DD
);

CREATE TABLE IF NOT EXISTS cabin_upgrades (
  upgrade_id TEXT PRIMARY KEY,
  unlocked INTEGER NOT NULL DEFAULT 0,
  unlocked_day INTEGER
);

CREATE TABLE IF NOT EXISTS inventory_items (
  instance_id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  category TEXT NOT NULL, -- 'rod'|'reel'|'line'|'leader'|'hook'|'tool'|'bait'|'groundbait'|'food'|'camp'
  quantity INTEGER NOT NULL DEFAULT 1,
  durability REAL NOT NULL DEFAULT 1.0,
  stored_in TEXT NOT NULL DEFAULT 'backpack' -- 'backpack' | 'cabin_chest'
);

CREATE TABLE IF NOT EXISTS rig_slots (
  slot_index INTEGER PRIMARY KEY CHECK (slot_index IN (0, 1, 2)),
  rod_instance_id TEXT,
  reel_instance_id TEXT,
  line_instance_id TEXT,
  leader_instance_id TEXT,
  hook_instance_id TEXT,
  bait_item_id TEXT,
  float_depth_meters REAL NOT NULL DEFAULT 1.5,
  drag_level INTEGER NOT NULL DEFAULT 5
);

CREATE TABLE IF NOT EXISTS keepnet_fish (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  species_id TEXT NOT NULL,
  weight_kg REAL NOT NULL,
  length_cm REAL NOT NULL,
  caught_day INTEGER NOT NULL,
  caught_waterbody_id TEXT NOT NULL,
  is_trophy INTEGER NOT NULL DEFAULT 0,
  used_as_live_bait INTEGER NOT NULL DEFAULT 0,
  smoked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS waterbody_state (
  waterbody_id TEXT PRIMARY KEY,
  sim_day INTEGER NOT NULL DEFAULT 1,
  area_ha REAL NOT NULL,
  carrying_capacity_kg_ha REAL NOT NULL,
  spawning_quality REAL NOT NULL,
  npc_fishing_pressure REAL NOT NULL,
  winterkill_risk REAL NOT NULL DEFAULT 0.15,
  fog_of_depth_mask BLOB
);

CREATE TABLE IF NOT EXISTS waterbody_cohorts (
  waterbody_id TEXT NOT NULL,
  species_id TEXT NOT NULL,
  age_years INTEGER NOT NULL,
  count INTEGER NOT NULL,
  avg_weight_kg REAL NOT NULL,
  PRIMARY KEY (waterbody_id, species_id, age_years)
);

CREATE TABLE IF NOT EXISTS tracked_fish (
  id TEXT PRIMARY KEY,
  waterbody_id TEXT NOT NULL,
  species_id TEXT NOT NULL,
  nickname TEXT,
  age_years REAL NOT NULL,
  length_cm REAL NOT NULL,
  weight_kg REAL NOT NULL,
  genetic_ceiling REAL NOT NULL,
  caution REAL NOT NULL,
  aggression REAL NOT NULL,
  home_x REAL NOT NULL,
  home_y REAL NOT NULL,
  roam_radius_norm REAL NOT NULL,
  hunger REAL NOT NULL DEFAULT 0.6,
  stress_hours_left REAL NOT NULL DEFAULT 0,
  escape_count INTEGER NOT NULL DEFAULT 0,
  cr_count INTEGER NOT NULL DEFAULT 0,
  bait_trauma_json TEXT NOT NULL DEFAULT '{}',
  line_trauma REAL NOT NULL DEFAULT 0,
  embedded_gear_json TEXT NOT NULL DEFAULT '[]',
  alive INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS map_user_pins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  waterbody_id TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  label TEXT NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS encounter_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  waterbody_id TEXT NOT NULL,
  fish_id TEXT,
  species_id TEXT NOT NULL,
  sim_day INTEGER NOT NULL,
  weight_kg REAL NOT NULL,
  outcome TEXT NOT NULL, -- 'caught' | 'released' | 'escaped' | 'line_break'
  bait_id TEXT NOT NULL,
  spot_x REAL NOT NULL,
  spot_y REAL NOT NULL,
  notes TEXT
);
