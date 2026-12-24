import fs from 'node:fs';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { MigrationRunner } from '../../../../shared/infrastructure/database/sqlite/migration.runner';
import { SqliteClient } from '../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { LocalSoundpadAssetsReader } from '../assets/local-soundpad-assets.reader';
import { OFFICIAL_SOUNDPAD_PACK } from './official-soundpad-catalog';

@Injectable()
export class OfficialSoundpadPackSeeder implements OnModuleInit {
  constructor(
    @Inject(SqliteClient) private readonly sqlite: SqliteClient,
    @Inject(MigrationRunner) private readonly migrationRunner: MigrationRunner,
    @Inject(LocalSoundpadAssetsReader)
    private readonly assetsReader: LocalSoundpadAssetsReader,
  ) {}

  onModuleInit(): void {
    this.migrationRunner.run();
    this.seed();
  }

  seed(): void {
    const stmt = this.sqlite.prepare(
      `INSERT OR IGNORE INTO soundpad_sounds
        (id, owner_id, label, emoji, mime_type, size_bytes, duration_ms, storage_key, builtin_asset, created_at)
       VALUES (?, NULL, ?, ?, 'audio/wav', ?, ?, NULL, ?, ?)`,
    );

    for (const item of OFFICIAL_SOUNDPAD_PACK) {
      const filePath = this.assetsReader.resolveSafePath(item.filename);
      const sizeBytes =
        filePath && fs.existsSync(filePath) ? fs.statSync(filePath).size : 1024;
      stmt.run(
        item.id,
        item.label,
        item.emoji,
        sizeBytes,
        item.durationMs,
        item.filename,
        item.createdAt,
      );
    }
  }
}
