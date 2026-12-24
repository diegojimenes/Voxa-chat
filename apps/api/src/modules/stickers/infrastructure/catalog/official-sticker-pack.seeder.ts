import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { MigrationRunner } from '../../../../shared/infrastructure/database/sqlite/migration.runner';
import { SqliteClient } from '../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { OFFICIAL_STICKER_PACK } from './official-sticker-catalog';

@Injectable()
export class OfficialStickerPackSeeder implements OnModuleInit {
  constructor(
    @Inject(SqliteClient) private readonly sqlite: SqliteClient,
    @Inject(MigrationRunner) private readonly migrationRunner: MigrationRunner,
  ) {}

  onModuleInit(): void {
    // Ensure migrations have executed before seeding regardless of module init order
    this.migrationRunner.run();
    this.seed();
  }

  seed(): void {
    const stmt = this.sqlite.prepare(
      `INSERT OR IGNORE INTO stickers
        (id, pack_slug, pack_name, label, media_key, builtin_asset, owner_id, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, NULL, ?)`,
    );

    for (const item of OFFICIAL_STICKER_PACK) {
      stmt.run(
        item.id,
        item.packSlug,
        item.packName,
        item.label,
        item.filename,
        item.createdAt,
      );
    }
  }
}
