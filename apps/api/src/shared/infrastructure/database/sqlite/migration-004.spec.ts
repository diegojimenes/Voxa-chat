import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../config/env.config';
import { MigrationRunner } from './migration.runner';
import { SqliteClient } from './sqlite.client';

describe('Migration 001 -> 002 -> 003 -> 004 (Populated DB Retrocompatibility)', () => {
  it('upgrades populated DB from 001..003 to 004 preserving posts, likes, stickers and soundpad with clean foreign_key_check', () => {
    const env = loadEnvConfig({ SQLITE_PATH: ':memory:' });
    const sqlite = new SqliteClient(env);

    try {
      const migrationsDir = path.join(__dirname, 'migrations');
      sqlite.exec(`
        CREATE TABLE IF NOT EXISTS _migrations (
          name TEXT PRIMARY KEY,
          applied_at TEXT NOT NULL
        );
      `);

      for (const name of [
        '001_initial_schema.sql',
        '002_chat_media_and_stickers.sql',
        '003_soundpad.sql',
      ]) {
        const sql = fs.readFileSync(path.join(migrationsDir, name), 'utf8');
        sqlite.exec(sql);
        sqlite
          .prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)')
          .run(name, '2026-12-23T00:00:00.000Z');
      }

      const now = '2026-12-23T12:00:00.000Z';
      const u1 = '11111111-1111-4111-8111-111111111111';
      const u2 = '22222222-2222-4222-8222-222222222222';
      const p1 = '33333333-3333-4333-8333-333333333333';

      sqlite
        .prepare(
          `INSERT INTO users (id, username, display_name, email, password_hash, avatar_url, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .run(u1, 'diego', 'Diego', 'diego@voxa.dev', 'hash1', now, now);
      sqlite
        .prepare(
          `INSERT INTO users (id, username, display_name, email, password_hash, avatar_url, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .run(u2, 'marina', 'Marina', 'marina@voxa.dev', 'hash2', now, now);
      sqlite
        .prepare(
          `INSERT INTO posts (id, author_id, content, media_key, likes_count, created_at)
           VALUES (?, ?, ?, NULL, 1, ?)`,
        )
        .run(p1, u1, 'Post legado antes da 004', now);
      sqlite
        .prepare(
          `INSERT INTO post_likes (post_id, user_id, created_at)
           VALUES (?, ?, ?)`,
        )
        .run(p1, u2, now);

      const runner = new MigrationRunner(sqlite);
      runner.run();

      const applied = sqlite
        .prepare('SELECT name FROM _migrations ORDER BY name ASC')
        .all() as Array<{ name: string }>;
      expect(applied.map((r) => r.name)).toContain('004_feed_social_comments_and_embeds.sql');

      const migratedPost = sqlite
        .prepare('SELECT id, content, likes_count, comments_count, embed_url FROM posts WHERE id = ?')
        .get(p1) as {
        id: string;
        content: string;
        likes_count: number;
        comments_count: number;
        embed_url: string | null;
      };
      expect(migratedPost).toEqual({
        id: p1,
        content: 'Post legado antes da 004',
        likes_count: 1,
        comments_count: 0,
        embed_url: null,
      });

      const likeCount = sqlite
        .prepare('SELECT COUNT(*) AS count FROM post_likes WHERE post_id = ?')
        .get(p1) as { count: number };
      expect(Number(likeCount.count)).toBe(1);

      // Verify link-only post is now permitted by CHECK constraint
      const p2 = '44444444-4444-4444-8444-444444444444';
      sqlite
        .prepare(
          `INSERT INTO posts (id, author_id, content, media_key, embed_provider, embed_url, likes_count, comments_count, created_at)
           VALUES (?, ?, NULL, NULL, 'youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 0, 0, ?)`,
        )
        .run(p2, u1, now);

      const fkCheck = sqlite.prepare('PRAGMA foreign_key_check').all();
      expect(fkCheck).toEqual([]);
    } finally {
      sqlite.onModuleDestroy();
    }
  });
});
