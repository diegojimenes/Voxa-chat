import { Inject, Injectable } from '@nestjs/common';
import type { SoundpadMimeType } from '@voxa/contracts';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { SoundpadSound } from '../../../domain/entities/soundpad-sound.entity';
import type { SoundpadSoundRepository } from '../../../domain/repositories/soundpad-sound.repository';

interface SoundpadRow {
  id: string;
  owner_id: string | null;
  label: string;
  emoji: string | null;
  mime_type: string;
  size_bytes: number;
  duration_ms: number;
  storage_key: string | null;
  builtin_asset: string | null;
  created_at: string;
}

function mapRow(row: SoundpadRow): SoundpadSound {
  return SoundpadSound.create({
    id: row.id,
    ownerId: row.owner_id,
    label: row.label,
    emoji: row.emoji,
    mimeType: row.mime_type as SoundpadMimeType,
    sizeBytes: Number(row.size_bytes),
    durationMs: Number(row.duration_ms),
    storageKey: row.storage_key,
    builtinAsset: row.builtin_asset,
    createdAt: row.created_at,
  });
}

@Injectable()
export class SqliteSoundpadSoundRepository implements SoundpadSoundRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async listOfficial(): Promise<SoundpadSound[]> {
    const rows = this.sqlite
      .prepare(
        `SELECT id, owner_id, label, emoji, mime_type, size_bytes, duration_ms, storage_key, builtin_asset, created_at
         FROM soundpad_sounds
         WHERE owner_id IS NULL
         ORDER BY created_at ASC`,
      )
      .all() as unknown as SoundpadRow[];
    return rows.map(mapRow);
  }

  async listByOwner(ownerId: string): Promise<SoundpadSound[]> {
    const rows = this.sqlite
      .prepare(
        `SELECT id, owner_id, label, emoji, mime_type, size_bytes, duration_ms, storage_key, builtin_asset, created_at
         FROM soundpad_sounds
         WHERE owner_id = ?
         ORDER BY created_at DESC`,
      )
      .all(ownerId) as unknown as SoundpadRow[];
    return rows.map(mapRow);
  }

  async countByOwner(ownerId: string): Promise<number> {
    const row = this.sqlite
      .prepare(
        `SELECT COUNT(*) AS count FROM soundpad_sounds WHERE owner_id = ?`,
      )
      .get(ownerId) as { count: number } | undefined;
    return Number(row?.count ?? 0);
  }

  async findById(soundId: string): Promise<SoundpadSound | null> {
    const row = this.sqlite
      .prepare(
        `SELECT id, owner_id, label, emoji, mime_type, size_bytes, duration_ms, storage_key, builtin_asset, created_at
         FROM soundpad_sounds
         WHERE id = ?`,
      )
      .get(soundId) as unknown as SoundpadRow | undefined;
    return row ? mapRow(row) : null;
  }

  async create(sound: SoundpadSound): Promise<SoundpadSound> {
    this.sqlite
      .prepare(
        `INSERT INTO soundpad_sounds
          (id, owner_id, label, emoji, mime_type, size_bytes, duration_ms, storage_key, builtin_asset, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sound.id,
        sound.ownerId,
        sound.label,
        sound.emoji,
        sound.mimeType,
        sound.sizeBytes,
        sound.durationMs,
        sound.storageKey,
        sound.builtinAsset,
        sound.createdAt,
      );
    return sound;
  }

  async deleteById(soundId: string): Promise<boolean> {
    const result = this.sqlite
      .prepare(`DELETE FROM soundpad_sounds WHERE id = ?`)
      .run(soundId);
    return Number(result.changes) > 0;
  }
}
