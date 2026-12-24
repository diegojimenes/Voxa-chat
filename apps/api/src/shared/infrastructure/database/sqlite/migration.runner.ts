import fs from 'node:fs';
import path from 'node:path';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { SqliteClient } from './sqlite.client';

@Injectable()
export class MigrationRunner implements OnModuleInit {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  onModuleInit(): void {
    this.run();
  }

  run(): void {
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS _migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const migrationsDir = path.join(__dirname, 'migrations');
    if (!fs.existsSync(migrationsDir)) {
      return;
    }

    const files = fs
      .readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql'))
      .sort();

    const checkStmt = this.sqlite.prepare('SELECT 1 FROM _migrations WHERE name = ?');
    const insertStmt = this.sqlite.prepare(
      'INSERT INTO _migrations (name, applied_at) VALUES (?, ?)',
    );

    for (const file of files) {
      const alreadyApplied = checkStmt.get(file);
      if (alreadyApplied) {
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');

      // SQLite requires PRAGMA foreign_keys = OFF outside any transaction
      // when migrations reconstruct referenced tables (12-step table rebuild).
      this.sqlite.exec('PRAGMA foreign_keys = OFF;');
      try {
        this.sqlite.exec('BEGIN IMMEDIATE');
        try {
          this.sqlite.exec(sql);
          const violations = this.sqlite.prepare('PRAGMA foreign_key_check').all();
          if (violations.length > 0) {
            throw new Error(
              `Migration ${file} failed foreign_key_check with ${violations.length} violation(s).`,
            );
          }
          insertStmt.run(file, new Date().toISOString());
          this.sqlite.exec('COMMIT');
        } catch (error) {
          this.sqlite.exec('ROLLBACK');
          throw error;
        }
      } finally {
        this.sqlite.exec('PRAGMA foreign_keys = ON;');
      }
    }
  }
}
