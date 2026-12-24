-- Migration 003: Voxa Soundpad (pacote oficial embutido + sons pessoais por usuário)
CREATE TABLE IF NOT EXISTS soundpad_sounds (
  id TEXT PRIMARY KEY,
  owner_id TEXT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (length(trim(label)) >= 1 AND length(label) <= 32),
  emoji TEXT NULL CHECK (emoji IS NULL OR length(emoji) <= 16),
  mime_type TEXT NOT NULL CHECK (
    mime_type IN ('audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm')
  ),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2097152),
  duration_ms INTEGER NOT NULL CHECK (duration_ms > 0 AND duration_ms <= 10000),
  storage_key TEXT NULL,
  builtin_asset TEXT NULL UNIQUE,
  created_at TEXT NOT NULL,
  CHECK (
    (owner_id IS NULL AND builtin_asset IS NOT NULL AND storage_key IS NULL)
    OR (owner_id IS NOT NULL AND storage_key IS NOT NULL AND builtin_asset IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_soundpad_owner
  ON soundpad_sounds(owner_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_soundpad_official
  ON soundpad_sounds(created_at ASC)
  WHERE owner_id IS NULL;
