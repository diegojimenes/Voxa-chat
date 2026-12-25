import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnvConfig } from '../../config/env.config';
import { MigrationRunner } from './migration.runner';
import { SqliteClient } from './sqlite.client';

describe('Migration 009 message edits', () => {
  it('adds nullable edited_at columns without changing existing message rows', () => {
    const sqlite = new SqliteClient(loadEnvConfig({ SQLITE_PATH: ':memory:' }));
    try {
      sqlite.exec('CREATE TABLE _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
      const dir = path.join(__dirname, 'migrations');
      for (const name of [
        '001_initial_schema.sql', '002_chat_media_and_stickers.sql',
        '003_soundpad.sql', '004_feed_social_comments_and_embeds.sql',
        '005_user_bio_connections_and_dm_requests.sql', '006_invitation_codes.sql',
        '007_personal_invitation_owners.sql', '008_space_settings.sql',
      ]) {
        sqlite.exec(fs.readFileSync(path.join(dir, name), 'utf8'));
        sqlite.prepare('INSERT INTO _migrations VALUES (?, ?)').run(name, '2026-12-25T00:00:00.000Z');
      }
      new MigrationRunner(sqlite).run();
      expect(sqlite.prepare("SELECT name FROM pragma_table_info('channel_messages') WHERE name = 'edited_at'").get()).toEqual({ name: 'edited_at' });
      expect(sqlite.prepare("SELECT name FROM pragma_table_info('direct_messages') WHERE name = 'edited_at'").get()).toEqual({ name: 'edited_at' });
      expect(sqlite.prepare('SELECT COUNT(*) AS count FROM channel_messages').get()).toEqual({ count: 0 });
      expect(sqlite.prepare('SELECT COUNT(*) AS count FROM direct_messages').get()).toEqual({ count: 0 });
    } finally {
      sqlite.onModuleDestroy();
    }
  });
});
