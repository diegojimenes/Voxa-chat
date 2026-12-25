import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../config/env.config';
import { MigrationRunner } from './migration.runner';
import { SqliteClient } from './sqlite.client';

describe('Migration 008 space settings', () => {
  it('preserves existing media and adds avatar/restriction columns without FK violations', () => {
    const sqlite = new SqliteClient(loadEnvConfig({ SQLITE_PATH: ':memory:' }));
    try {
      sqlite.exec('CREATE TABLE _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
      const dir = path.join(__dirname, 'migrations');
      for (const name of [
        '001_initial_schema.sql', '002_chat_media_and_stickers.sql', '003_soundpad.sql',
        '004_feed_social_comments_and_embeds.sql', '005_user_bio_connections_and_dm_requests.sql',
        '006_invitation_codes.sql', '007_personal_invitation_owners.sql',
      ]) {
        sqlite.exec(fs.readFileSync(path.join(dir, name), 'utf8'));
        sqlite.prepare('INSERT INTO _migrations VALUES (?, ?)').run(name, '2026-12-24T00:00:00.000Z');
      }
      const user = '11111111-1111-4111-8111-111111111111';
      const group = '22222222-2222-4222-8222-222222222222';
      const channel = '33333333-3333-4333-8333-333333333333';
      const now = '2026-12-24T00:00:00.000Z';
      sqlite.prepare('INSERT INTO users (id, username, display_name, email, password_hash, avatar_url, bio, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?)').run(user, 'owner', 'Owner', 'owner@example.com', 'hash', now, now);
      sqlite.prepare('INSERT INTO groups (id, name, description, invite_code, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(group, 'Space', null, 'SPACE01', user, now, now);
      sqlite.prepare('INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(group, user, 'OWNER', now);
      sqlite.prepare('INSERT INTO channels (id, group_id, name, type, max_participants, created_at) VALUES (?, ?, ?, ?, NULL, ?)').run(channel, group, 'geral', 'TEXT', now);
      sqlite.prepare('INSERT INTO media_assets (media_key, owner_id, purpose, mime_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)').run('feed/legacy.png', user, 'feed', 'image/png', 10, now);
      new MigrationRunner(sqlite).run();
      sqlite.prepare('UPDATE media_assets SET purpose = ? WHERE media_key = ?').run('space', 'feed/legacy.png');
      sqlite.prepare('UPDATE groups SET avatar_media_key = ? WHERE id = ?').run('feed/legacy.png', group);
      sqlite.prepare('UPDATE group_members SET restricted_until = ? WHERE group_id = ? AND user_id = ?').run('2026-12-25T00:00:00.000Z', group, user);
      expect(sqlite.prepare('SELECT purpose FROM media_assets WHERE media_key = ?').get('feed/legacy.png')).toEqual({ purpose: 'space' });
      expect((sqlite.prepare('PRAGMA foreign_key_check').all())).toEqual([]);
    } finally {
      sqlite.onModuleDestroy();
    }
  });
});
