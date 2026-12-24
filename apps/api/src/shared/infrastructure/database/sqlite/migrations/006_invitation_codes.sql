CREATE TABLE IF NOT EXISTS invitation_codes (
  code_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  used_at TEXT NULL
);
