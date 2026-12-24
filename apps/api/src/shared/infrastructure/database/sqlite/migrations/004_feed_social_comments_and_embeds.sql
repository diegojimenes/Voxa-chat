-- Migration 004: Grafo social (user_follows), comentários com figurinhas (feed_comments) e embeds ricos em posts

-- 1. Tabela de seguidores
CREATE TABLE IF NOT EXISTS user_follows (
  follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id != following_id)
);

CREATE INDEX IF NOT EXISTS idx_user_follows_following
  ON user_follows(following_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_follows_follower
  ON user_follows(follower_id, created_at DESC);

-- 2. Evolução segura de posts (comments_count + metadados de embed + suporte a post somente com link)
CREATE TABLE posts_v2 (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id),
  content TEXT NULL,
  media_key TEXT NULL REFERENCES media_assets(media_key),
  embed_provider TEXT NULL CHECK (embed_provider IN ('youtube', 'spotify', 'reddit', 'link')),
  embed_url TEXT NULL,
  embed_title TEXT NULL,
  embed_description TEXT NULL,
  embed_image_url TEXT NULL,
  embed_site_name TEXT NULL,
  embed_video_id TEXT NULL,
  embed_iframe_url TEXT NULL,
  likes_count INTEGER NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  comments_count INTEGER NOT NULL DEFAULT 0 CHECK (comments_count >= 0),
  created_at TEXT NOT NULL,
  CHECK (
    (content IS NOT NULL AND length(trim(content)) > 0 AND length(trim(content)) <= 1000)
    OR media_key IS NOT NULL
    OR embed_url IS NOT NULL
  ),
  CHECK (
    (embed_provider IS NULL AND embed_url IS NULL AND embed_iframe_url IS NULL)
    OR (embed_provider IS NOT NULL AND embed_url IS NOT NULL)
  )
);

INSERT INTO posts_v2 (id, author_id, content, media_key, likes_count, comments_count, created_at)
SELECT id, author_id, content, media_key, likes_count, 0, created_at
FROM posts;

DROP TABLE posts;
ALTER TABLE posts_v2 RENAME TO posts;

CREATE INDEX IF NOT EXISTS idx_posts_feed
  ON posts(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_posts_author_created
  ON posts(author_id, created_at DESC, id DESC);

-- 3. Comentários em posts (texto/emojis até 300 chars e/ou figurinha com snapshot)
CREATE TABLE IF NOT EXISTS feed_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id),
  content TEXT NOT NULL DEFAULT '',
  sticker_id TEXT NULL REFERENCES stickers(id) ON DELETE SET NULL,
  sticker_url TEXT NULL,
  sticker_media_key TEXT NULL REFERENCES media_assets(media_key),
  sticker_label TEXT NULL,
  created_at TEXT NOT NULL,
  CHECK (length(content) <= 300),
  CHECK (length(trim(content)) > 0 OR sticker_url IS NOT NULL),
  CHECK (
    (sticker_id IS NULL AND sticker_url IS NULL AND sticker_media_key IS NULL AND sticker_label IS NULL)
    OR (sticker_url IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_feed_comments_post
  ON feed_comments(post_id, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_feed_comments_sticker_media
  ON feed_comments(sticker_media_key)
  WHERE sticker_media_key IS NOT NULL;
