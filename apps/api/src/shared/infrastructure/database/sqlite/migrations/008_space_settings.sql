-- Issue #11: space profile/settings, member restrictions and channel renames.
-- The rebuild keeps every existing media asset and is safe for populated databases.

CREATE TABLE media_assets_v2 (
  media_key TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL DEFAULT 'feed' CHECK (purpose IN ('feed', 'chat', 'sticker', 'avatar', 'space')),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 8388608),
  created_at TEXT NOT NULL,
  CHECK (
    (purpose IN ('feed', 'chat', 'avatar', 'space') AND mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND size_bytes <= 5242880)
    OR (purpose = 'chat' AND mime_type = 'image/gif' AND size_bytes <= 8388608)
    OR (purpose = 'sticker' AND mime_type IN ('image/png', 'image/webp') AND size_bytes <= 1048576)
  )
);
INSERT INTO media_assets_v2 (media_key, owner_id, purpose, mime_type, size_bytes, created_at)
SELECT media_key, owner_id, purpose, mime_type, size_bytes, created_at FROM media_assets;
DROP TABLE media_assets;
ALTER TABLE media_assets_v2 RENAME TO media_assets;
CREATE INDEX IF NOT EXISTS idx_media_assets_owner_purpose ON media_assets(owner_id, purpose);

ALTER TABLE groups ADD COLUMN avatar_media_key TEXT NULL REFERENCES media_assets(media_key) ON DELETE SET NULL;
ALTER TABLE group_members ADD COLUMN restricted_until TEXT NULL;
ALTER TABLE channels ADD COLUMN updated_at TEXT NULL;
UPDATE channels SET updated_at = created_at WHERE updated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_group_members_restricted ON group_members(group_id, restricted_until);
