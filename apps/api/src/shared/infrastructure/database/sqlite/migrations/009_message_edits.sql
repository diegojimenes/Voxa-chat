-- Issue #23: allow authors to edit message text while preserving the original timestamp.
ALTER TABLE channel_messages ADD COLUMN edited_at TEXT NULL;
ALTER TABLE direct_messages ADD COLUMN edited_at TEXT NULL;
