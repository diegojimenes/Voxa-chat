import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../config/env.config';
import { MigrationRunner } from './migration.runner';
import { SqliteClient } from './sqlite.client';

describe('Migration 001 -> 002 -> 003 -> 004 -> 005 (Populated DB & DM Promotion)', () => {
  it('adds bio, creates user_connections, promotes existing direct_conversations to ACCEPTED and passes foreign_key_check', () => {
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
        '004_feed_social_comments_and_embeds.sql',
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
      const convId = '33333333-3333-4333-8333-333333333333';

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
          `INSERT INTO direct_conversations (id, user_a_id, user_b_id, created_at, last_message_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(convId, u1, u2, now, now);

      const runner = new MigrationRunner(sqlite);
      runner.run();

      const applied = sqlite
        .prepare('SELECT name FROM _migrations ORDER BY name ASC')
        .all() as Array<{ name: string }>;
      expect(applied.map((r) => r.name)).toContain(
        '005_user_bio_connections_and_dm_requests.sql',
      );

      // Existing user now has bio = NULL and can be updated
      sqlite.prepare('UPDATE users SET bio = ? WHERE id = ?').run('Bio do Diego', u1);
      const userRow = sqlite
        .prepare('SELECT bio FROM users WHERE id = ?')
        .get(u1) as { bio: string | null };
      expect(userRow.bio).toBe('Bio do Diego');

      // Existing DM conversation was promoted to ACCEPTED connection
      const promoted = sqlite
        .prepare(
          'SELECT id, user_a_id, user_b_id, status, source FROM user_connections WHERE user_a_id = ? AND user_b_id = ?',
        )
        .get(u1, u2) as {
        id: string;
        user_a_id: string;
        user_b_id: string;
        status: string;
        source: string;
      };
      expect(promoted).toEqual({
        id: convId,
        user_a_id: u1,
        user_b_id: u2,
        status: 'ACCEPTED',
        source: 'CONNECTION',
      });

      const fkCheck = sqlite.prepare('PRAGMA foreign_key_check').all();
      expect(fkCheck).toEqual([]);
    } finally {
      sqlite.onModuleDestroy();
    }
  });
});
