-- Migration 002: Evolucao de media_assets, tabela stickers e anexos em channel_messages / direct_messages
-- Requer MigrationRunner executando PRAGMA foreign_keys = OFF fora da transacao e PRAGMA foreign_key_check antes do COMMIT.

-- 1. Reconstrucao segura de media_assets (suporte a GIF <= 8 MB, Imagem <= 5 MB, Figurinha <= 1 MB)
CREATE TABLE media_assets_v2 (
  media_key TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL DEFAULT 'feed' CHECK (purpose IN ('feed', 'chat', 'sticker')),
  mime_type TEXT NOT NULL CHECK (
    mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
  ),
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 8388608),
  created_at TEXT NOT NULL,
  CHECK (
    (purpose = 'feed' AND mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND size_bytes <= 5242880)
    OR (purpose = 'chat' AND mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND size_bytes <= 5242880)
    OR (purpose = 'chat' AND mime_type = 'image/gif' AND size_bytes <= 8388608)
    OR (purpose = 'sticker' AND mime_type IN ('image/png', 'image/webp') AND size_bytes <= 1048576)
  )
);

INSERT INTO media_assets_v2 (media_key, owner_id, purpose, mime_type, size_bytes, created_at)
SELECT media_key, owner_id, 'feed', mime_type, size_bytes, created_at
FROM media_assets;

DROP TABLE media_assets;
ALTER TABLE media_assets_v2 RENAME TO media_assets;
CREATE INDEX IF NOT EXISTS idx_media_assets_owner_purpose ON media_assets(owner_id, purpose);

-- 2. Tabela de figurinhas (pacote oficial embutido com owner_id NULL + figurinhas customizadas)
CREATE TABLE IF NOT EXISTS stickers (
  id TEXT PRIMARY KEY,
  pack_slug TEXT NOT NULL,
  pack_name TEXT NOT NULL,
  label TEXT NOT NULL,
  media_key TEXT NULL REFERENCES media_assets(media_key),
  builtin_asset TEXT NULL UNIQUE,
  owner_id TEXT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  CHECK (
    (owner_id IS NULL AND builtin_asset IS NOT NULL AND media_key IS NULL)
    OR (owner_id IS NOT NULL AND media_key IS NOT NULL AND builtin_asset IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_stickers_pack ON stickers(pack_slug, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_stickers_owner ON stickers(owner_id, created_at DESC);

-- 3. Evolucao de channel_messages com anexos opcionais (IMAGE, GIF, STICKER)
CREATE TABLE channel_messages_v2 (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id),
  content TEXT NOT NULL DEFAULT '',
  attachment_type TEXT NULL CHECK (attachment_type IN ('IMAGE', 'GIF', 'STICKER')),
  attachment_media_key TEXT NULL REFERENCES media_assets(media_key),
  attachment_url TEXT NULL,
  attachment_sticker_id TEXT NULL REFERENCES stickers(id) ON DELETE SET NULL,
  attachment_label TEXT NULL,
  attachment_width INTEGER NULL CHECK (attachment_width IS NULL OR attachment_width > 0),
  attachment_height INTEGER NULL CHECK (attachment_height IS NULL OR attachment_height > 0),
  created_at TEXT NOT NULL,
  CHECK (
    length(trim(content)) > 0
    OR attachment_type IS NOT NULL
  ),
  CHECK (
    (attachment_type IS NULL
      AND attachment_media_key IS NULL
      AND attachment_url IS NULL
      AND attachment_sticker_id IS NULL)
    OR (attachment_type = 'IMAGE' AND attachment_media_key IS NOT NULL)
    OR (attachment_type = 'GIF' AND (attachment_media_key IS NOT NULL OR attachment_url IS NOT NULL))
    OR (attachment_type = 'STICKER'
      AND length(trim(content)) = 0
      AND (attachment_media_key IS NOT NULL OR attachment_url IS NOT NULL))
  )
);

INSERT INTO channel_messages_v2 (id, channel_id, author_id, content, created_at)
SELECT id, channel_id, author_id, content, created_at
FROM channel_messages;

DROP TABLE channel_messages;
ALTER TABLE channel_messages_v2 RENAME TO channel_messages;
CREATE INDEX IF NOT EXISTS idx_channel_messages_feed
  ON channel_messages(channel_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_channel_messages_media_key
  ON channel_messages(attachment_media_key)
  WHERE attachment_media_key IS NOT NULL;

-- 4. Evolucao de direct_messages com anexos opcionais (IMAGE, GIF, STICKER)
CREATE TABLE direct_messages_v2 (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id),
  content TEXT NOT NULL DEFAULT '',
  attachment_type TEXT NULL CHECK (attachment_type IN ('IMAGE', 'GIF', 'STICKER')),
  attachment_media_key TEXT NULL REFERENCES media_assets(media_key),
  attachment_url TEXT NULL,
  attachment_sticker_id TEXT NULL REFERENCES stickers(id) ON DELETE SET NULL,
  attachment_label TEXT NULL,
  attachment_width INTEGER NULL CHECK (attachment_width IS NULL OR attachment_width > 0),
  attachment_height INTEGER NULL CHECK (attachment_height IS NULL OR attachment_height > 0),
  created_at TEXT NOT NULL,
  CHECK (
    length(trim(content)) > 0
    OR attachment_type IS NOT NULL
  ),
  CHECK (
    (attachment_type IS NULL
      AND attachment_media_key IS NULL
      AND attachment_url IS NULL
      AND attachment_sticker_id IS NULL)
    OR (attachment_type = 'IMAGE' AND attachment_media_key IS NOT NULL)
    OR (attachment_type = 'GIF' AND (attachment_media_key IS NOT NULL OR attachment_url IS NOT NULL))
    OR (attachment_type = 'STICKER'
      AND length(trim(content)) = 0
      AND (attachment_media_key IS NOT NULL OR attachment_url IS NOT NULL))
  )
);

INSERT INTO direct_messages_v2 (id, conversation_id, sender_id, content, created_at)
SELECT id, conversation_id, sender_id, content, created_at
FROM direct_messages;

DROP TABLE direct_messages;
ALTER TABLE direct_messages_v2 RENAME TO direct_messages;
CREATE INDEX IF NOT EXISTS idx_dm_messages_feed
  ON direct_messages(conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_dm_messages_media_key
  ON direct_messages(attachment_media_key)
  WHERE attachment_media_key IS NOT NULL;
