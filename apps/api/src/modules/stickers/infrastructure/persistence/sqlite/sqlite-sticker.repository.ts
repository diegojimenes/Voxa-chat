import { Inject, Injectable } from '@nestjs/common';
import type { StickerScope } from '@voxa/contracts';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { Sticker } from '../../../domain/entities/sticker.entity';
import type { StickerRepository } from '../../../domain/repositories/sticker.repository';

interface StickerRow {
  id: string;
  pack_slug: string;
  pack_name: string;
  label: string;
  media_key: string | null;
  builtin_asset: string | null;
  owner_id: string | null;
  created_at: string;
}

function mapRow(row: StickerRow): Sticker {
  return Sticker.rehydrate({
    id: row.id,
    packSlug: row.pack_slug,
    packName: row.pack_name,
    label: row.label,
    mediaKey: row.media_key,
    builtinAsset: row.builtin_asset,
    ownerId: row.owner_id,
    createdAt: row.created_at,
  });
}

@Injectable()
export class SqliteStickerRepository implements StickerRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async listForUser(userId: string, scope: StickerScope): Promise<Sticker[]> {
    let rows: StickerRow[];
    if (scope === 'official') {
      rows = this.sqlite
        .prepare(
          `SELECT * FROM stickers
           WHERE owner_id IS NULL
           ORDER BY pack_slug ASC, created_at ASC`,
        )
        .all() as unknown as StickerRow[];
    } else if (scope === 'mine') {
      rows = this.sqlite
        .prepare(
          `SELECT * FROM stickers
           WHERE owner_id = ?
           ORDER BY created_at DESC`,
        )
        .all(userId) as unknown as StickerRow[];
    } else {
      rows = this.sqlite
        .prepare(
          `SELECT * FROM stickers
           WHERE owner_id IS NULL OR owner_id = ?
           ORDER BY
             CASE WHEN owner_id IS NULL THEN 0 ELSE 1 END ASC,
             CASE WHEN owner_id IS NULL THEN created_at ELSE '' END ASC,
             CASE WHEN owner_id IS NOT NULL THEN created_at ELSE '' END DESC`,
        )
        .all(userId) as unknown as StickerRow[];
    }
    return rows.map(mapRow);
  }

  async findById(stickerId: string): Promise<Sticker | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM stickers WHERE id = ? LIMIT 1')
      .get(stickerId) as StickerRow | undefined;
    return row ? mapRow(row) : null;
  }

  async save(sticker: Sticker): Promise<void> {
    this.sqlite
      .prepare(
        `INSERT INTO stickers
          (id, pack_slug, pack_name, label, media_key, builtin_asset, owner_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sticker.id,
        sticker.packSlug,
        sticker.packName,
        sticker.label,
        sticker.mediaKey,
        sticker.builtinAsset,
        sticker.ownerId,
        sticker.createdAt,
      );
  }

  async deleteById(stickerId: string): Promise<void> {
    this.sqlite.prepare('DELETE FROM stickers WHERE id = ?').run(stickerId);
  }
}
