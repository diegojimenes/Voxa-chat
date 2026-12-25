-- Issue #22: reactions for channel and direct messages.
CREATE TABLE IF NOT EXISTS message_reactions (
  message_type TEXT NOT NULL CHECK (message_type IN ('CHANNEL', 'DM')),
  message_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (length(trim(emoji)) BETWEEN 1 AND 32),
  created_at TEXT NOT NULL,
  PRIMARY KEY (message_type, message_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_message_reactions_message
  ON message_reactions(message_type, message_id);
