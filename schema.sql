CREATE TABLE IF NOT EXISTS fortunes (
  id TEXT PRIMARY KEY,
  level TEXT NOT NULL,
  food_name TEXT NOT NULL,
  category TEXT NOT NULL,
  short_text TEXT NOT NULL,
  full_text TEXT NOT NULL,
  good_for TEXT NOT NULL,
  avoid_text TEXT NOT NULL,
  lucky_pairing TEXT NOT NULL,
  success_conclusion TEXT NOT NULL,
  fail_conclusion TEXT NOT NULL,
  is_hidden INTEGER NOT NULL DEFAULT 0,
  weight INTEGER NOT NULL DEFAULT 1 CHECK(weight > 0),
  image TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id TEXT NOT NULL,
  fortune_id TEXT NOT NULL,
  cup_attempts INTEGER NOT NULL DEFAULT 0,
  consecutive_positive INTEGER NOT NULL DEFAULT 0,
  confirmed INTEGER NOT NULL DEFAULT 0,
  drawn_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(client_id, fortune_id),
  FOREIGN KEY (fortune_id) REFERENCES fortunes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fortunes_active ON fortunes(is_active, is_hidden);
CREATE INDEX IF NOT EXISTS idx_collections_client ON collections(client_id, drawn_at DESC);
