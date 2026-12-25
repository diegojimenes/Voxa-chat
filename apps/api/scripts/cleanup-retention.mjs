#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const RETENTION_DAYS = 7;
const cutoffIso = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
const databasePath = path.resolve(process.cwd(), process.env.SQLITE_PATH || './storage/voxa.db');
const mediaRoot = path.resolve(process.cwd(), process.env.MEDIA_LOCAL_DIR || './storage/uploads');

function resolveSafeMediaPath(key) {
  const normalized = String(key).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0') || normalized.includes('..') || path.isAbsolute(normalized)) {
    throw new Error(`Chave de mídia inválida: ${normalized}`);
  }
  const resolved = path.resolve(mediaRoot, normalized);
  const relative = path.relative(mediaRoot, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Caminho de mídia fora do diretório permitido: ${normalized}`);
  }
  return resolved;
}

const db = new DatabaseSync(databasePath);
db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 10000;');

let channelMessages = 0;
let directMessages = 0;
let mediaFiles = 0;
try {
  db.exec('BEGIN IMMEDIATE;');
  channelMessages = Number(
    db.prepare('DELETE FROM channel_messages WHERE created_at < ?').run(cutoffIso).changes,
  );
  directMessages = Number(
    db.prepare('DELETE FROM direct_messages WHERE created_at < ?').run(cutoffIso).changes,
  );
  db.prepare(
    `UPDATE direct_conversations
     SET last_message_at = COALESCE(
       (SELECT MAX(dm.created_at) FROM direct_messages dm WHERE dm.conversation_id = direct_conversations.id),
       created_at
     )`,
  ).run();

  const orphanedMedia = db.prepare(
    `SELECT m.media_key
     FROM media_assets m
     WHERE m.created_at < ?
       AND m.purpose <> 'space'
       AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.media_key = m.media_key)
       AND NOT EXISTS (SELECT 1 FROM channel_messages cm WHERE cm.attachment_media_key = m.media_key)
       AND NOT EXISTS (SELECT 1 FROM direct_messages dm WHERE dm.attachment_media_key = m.media_key)
       AND NOT EXISTS (SELECT 1 FROM stickers s WHERE s.media_key = m.media_key)
       AND NOT EXISTS (SELECT 1 FROM feed_comments fc WHERE fc.sticker_media_key = m.media_key)
     ORDER BY m.created_at ASC`,
  ).all(cutoffIso);

  const deleteAsset = db.prepare('DELETE FROM media_assets WHERE media_key = ?');
  for (const row of orphanedMedia) {
    const key = String(row.media_key);
    await fs.rm(resolveSafeMediaPath(key), { force: true });
    deleteAsset.run(key);
    mediaFiles += 1;
  }

  db.exec('COMMIT;');
  console.log(
    `[voxa-retention] cutoff=${cutoffIso} channel_messages=${channelMessages} direct_messages=${directMessages} unreferenced_media=${mediaFiles}`,
  );
} catch (error) {
  try {
    db.exec('ROLLBACK;');
  } catch {}
  console.error('[voxa-retention] cleanup failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
} finally {
  db.close();
}
