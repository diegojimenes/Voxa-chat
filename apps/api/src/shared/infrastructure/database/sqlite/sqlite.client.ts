import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ENV_CONFIG, type EnvConfig } from '../../config/env.config';
import type { DatabaseHealthPort } from '../../../domain/ports/database-health.port';

@Injectable()
export class SqliteClient implements OnModuleDestroy, DatabaseHealthPort {
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    const dbPath = env.SQLITE_PATH;
    if (dbPath !== ':memory:') {
      const resolvedPath = path.resolve(process.cwd(), dbPath);
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
      this.db = new DatabaseSync(resolvedPath);
      this.db.exec('PRAGMA journal_mode = WAL;');
    } else {
      this.db = new DatabaseSync(':memory:');
    }

    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  get connection(): DatabaseSync {
    return this.db;
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  prepare(sql: string) {
    return this.db.prepare(sql);
  }

  ping(): boolean {
    if (this.closed) {
      return false;
    }
    try {
      const row = this.db.prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
      return row?.ok === 1;
    } catch {
      return false;
    }
  }

  onModuleDestroy(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
