import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../config/env.config';
import { MigrationRunner } from './migration.runner';
import { SqliteClient } from './sqlite.client';

describe('Migration 001 -> Populated DB -> 002 (Foreign Key Safe Rebuild)', () => {
  it('migrates populated voxa schema from 001 to 002 preserving 100% of records with clean foreign_key_check', () => {
    const env = loadEnvConfig({ SQLITE_PATH: ':memory:' });
    const sqlite = new SqliteClient(env);

    try {
      // Apply ONLY 001_initial_schema.sql and mark it in _migrations
      const migration001Path = path.join(
        __dirname,
        'migrations',
        '001_initial_schema.sql',
      );
      const sql001 = fs.readFileSync(migration001Path, 'utf8');
      sqlite.exec(`
        CREATE TABLE IF NOT EXISTS _migrations (
          name TEXT PRIMARY KEY,
          applied_at TEXT NOT NULL
        );
      `);
      sqlite.exec(sql001);
      sqlite
        .prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)')
        .run('001_initial_schema.sql', '2026-12-20T00:00:00.000Z');

      const now = '2026-12-21T10:00:00.000Z';
      const u1 = '11111111-1111-4111-8111-111111111111';
      const u2 = '22222222-2222-4222-8222-222222222222';
      const g1 = '33333333-3333-4333-8333-333333333333';
      const c1 = '44444444-4444-4444-8444-444444444444';
      const cm1 = '55555555-5555-4555-8555-555555555555';
      const conv1 = '66666666-6666-4666-8666-666666666666';
      const dm1 = '77777777-7777-4777-8777-777777777777';
      const p1 = '88888888-8888-4888-8888-888888888888';
      const mediaKey = 'feed/2026/12/legacy-photo.jpg';

      // Populate every table referencing media_assets, channels, conversations, users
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
          `INSERT INTO groups (id, name, description, invite_code, owner_id, created_at, updated_at)
           VALUES (?, ?, NULL, ?, ?, ?, ?)`,
        )
        .run(g1, 'Voxa Core', 'VOXA1234', u1, now, now);
      sqlite
        .prepare(
          `INSERT INTO group_members (group_id, user_id, role, joined_at)
           VALUES (?, ?, 'OWNER', ?)`,
        )
        .run(g1, u1, now);
      sqlite
        .prepare(
          `INSERT INTO group_members (group_id, user_id, role, joined_at)
           VALUES (?, ?, 'MEMBER', ?)`,
        )
        .run(g1, u2, now);

      sqlite
        .prepare(
          `INSERT INTO channels (id, group_id, name, type, max_participants, created_at)
           VALUES (?, ?, 'geral', 'TEXT', NULL, ?)`,
        )
        .run(c1, g1, now);

      sqlite
        .prepare(
          `INSERT INTO channel_messages (id, channel_id, author_id, content, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(cm1, c1, u1, 'Mensagem antiga de canal', now);

      sqlite
        .prepare(
          `INSERT INTO direct_conversations (id, user_a_id, user_b_id, created_at, last_message_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(conv1, u1, u2, now, now);

      sqlite
        .prepare(
          `INSERT INTO direct_messages (id, conversation_id, sender_id, content, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(dm1, conv1, u2, 'Mensagem antiga de DM', now);

      sqlite
        .prepare(
          `INSERT INTO media_assets (media_key, owner_id, mime_type, size_bytes, created_at)
           VALUES (?, ?, 'image/jpeg', 12345, ?)`,
        )
        .run(mediaKey, u1, now);

      sqlite
        .prepare(
          `INSERT INTO posts (id, author_id, content, media_key, likes_count, created_at)
           VALUES (?, ?, 'Post legado com foto', ?, 1, ?)`,
        )
        .run(p1, u1, mediaKey, now);

      sqlite
        .prepare(
          `INSERT INTO post_likes (post_id, user_id, created_at)
           VALUES (?, ?, ?)`,
        )
        .run(p1, u2, now);

      // Run MigrationRunner -> applies 002_chat_media_and_stickers.sql
      const runner = new MigrationRunner(sqlite);
      runner.run();

      // Foreign keys must be back ON and 0 violations
      const fkState = sqlite.prepare('PRAGMA foreign_keys').get() as {
        foreign_keys: number;
      };
      expect(fkState.foreign_keys).toBe(1);
      expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);

      // Verify 100% data preservation
      const mediaRow = sqlite
        .prepare('SELECT * FROM media_assets WHERE media_key = ?')
        .get(mediaKey) as { purpose: string; mime_type: string; size_bytes: number };
      expect(mediaRow).toBeDefined();
      expect(mediaRow.purpose).toBe('feed');
      expect(mediaRow.mime_type).toBe('image/jpeg');
      expect(Number(mediaRow.size_bytes)).toBe(12345);

      const postRow = sqlite
        .prepare('SELECT * FROM posts WHERE id = ?')
        .get(p1) as { content: string; media_key: string; likes_count: number };
      expect(postRow.content).toBe('Post legado com foto');
      expect(postRow.media_key).toBe(mediaKey);
      expect(Number(postRow.likes_count)).toBe(1);

      const channelMsg = sqlite
        .prepare('SELECT * FROM channel_messages WHERE id = ?')
        .get(cm1) as { content: string; attachment_type: string | null };
      expect(channelMsg.content).toBe('Mensagem antiga de canal');
      expect(channelMsg.attachment_type).toBeNull();

      const dmRow = sqlite
        .prepare('SELECT * FROM direct_messages WHERE id = ?')
        .get(dm1) as { content: string; attachment_type: string | null };
      expect(dmRow.content).toBe('Mensagem antiga de DM');
      expect(dmRow.attachment_type).toBeNull();

      // Verify new DB constraints reject empty message and sticker with caption
      expect(() =>
        sqlite
          .prepare(
            `INSERT INTO channel_messages (id, channel_id, author_id, content, created_at)
             VALUES ('99999999-9999-4999-8999-999999999999', ?, ?, '   ', ?)`,
          )
          .run(c1, u1, now),
      ).toThrow();

      expect(() =>
        sqlite
          .prepare(
            `INSERT INTO channel_messages (id, channel_id, author_id, content, attachment_type, attachment_url, created_at)
             VALUES ('99999999-9999-4999-8999-999999999998', ?, ?, 'legenda', 'STICKER', '/api/v1/stickers/assets/voxa-gg.png', ?)`,
          )
          .run(c1, u1, now),
      ).toThrow();

      // Idempotent second run
      expect(() => runner.run()).not.toThrow();
    } finally {
      sqlite.onModuleDestroy();
    }
  });
});
