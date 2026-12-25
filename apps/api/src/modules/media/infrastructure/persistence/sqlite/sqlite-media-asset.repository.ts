import { Inject, Injectable } from '@nestjs/common';
import type { MediaPurpose } from '@voxa/contracts';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { MediaAsset } from '../../../domain/entities/media-asset.entity';
import type { AllowedMediaMimeType } from '../../../domain/ports/media-storage.port';
import type { MediaAssetRepository } from '../../../domain/repositories/media-asset.repository';

interface MediaAssetRow {
  media_key: string;
  owner_id: string;
  purpose: MediaPurpose;
  mime_type: AllowedMediaMimeType;
  size_bytes: number;
  created_at: string;
}

function mapRow(row: MediaAssetRow): MediaAsset {
  return MediaAsset.rehydrate({
    mediaKey: row.media_key,
    ownerId: row.owner_id,
    purpose: row.purpose ?? 'feed',
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    createdAt: row.created_at,
  });
}

@Injectable()
export class SqliteMediaAssetRepository implements MediaAssetRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async save(asset: MediaAsset): Promise<void> {
    this.sqlite
      .prepare(
        `INSERT INTO media_assets (media_key, owner_id, purpose, mime_type, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        asset.mediaKey,
        asset.ownerId,
        asset.purpose,
        asset.mimeType,
        asset.sizeBytes,
        asset.createdAt,
      );
  }

  async findByKey(mediaKey: string): Promise<MediaAsset | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM media_assets WHERE media_key = ? LIMIT 1')
      .get(mediaKey) as MediaAssetRow | undefined;
    return row ? mapRow(row) : null;
  }

  async deleteByKey(mediaKey: string): Promise<void> {
    this.sqlite
      .prepare('DELETE FROM media_assets WHERE media_key = ?')
      .run(mediaKey);
  }

  async isReferencedByAnyContent(mediaKey: string): Promise<boolean> {
    const row = this.sqlite
      .prepare(
        `SELECT 1 AS found FROM posts WHERE media_key = ?
         UNION ALL
         SELECT 1 AS found FROM channel_messages WHERE attachment_media_key = ?
         UNION ALL
         SELECT 1 AS found FROM direct_messages WHERE attachment_media_key = ?
         UNION ALL
         SELECT 1 AS found FROM stickers WHERE media_key = ?
         UNION ALL
         SELECT 1 AS found FROM feed_comments WHERE sticker_media_key = ?
         LIMIT 1`,
      )
      .get(mediaKey, mediaKey, mediaKey, mediaKey, mediaKey);
    return Boolean(row);
  }

  async listUnreferencedOlderThan(
    cutoffIso: string,
    limit = 100,
  ): Promise<string[]> {
    const rows = this.sqlite
      .prepare(
        `SELECT m.media_key
         FROM media_assets m
         WHERE m.created_at < ?
           AND m.purpose <> 'space'
           AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.media_key = m.media_key)
           AND NOT EXISTS (SELECT 1 FROM channel_messages cm WHERE cm.attachment_media_key = m.media_key)
           AND NOT EXISTS (SELECT 1 FROM direct_messages dm WHERE dm.attachment_media_key = m.media_key)
           AND NOT EXISTS (SELECT 1 FROM stickers s WHERE s.media_key = m.media_key)
           AND NOT EXISTS (SELECT 1 FROM feed_comments fc WHERE fc.sticker_media_key = m.media_key)
         ORDER BY m.created_at ASC
         LIMIT ?`,
      )
      .all(cutoffIso, limit) as Array<{ media_key: string }>;
    return rows.map((r) => r.media_key);
  }
}
