import { Inject, Injectable } from '@nestjs/common';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import type { InvitationCodeRepository } from '../../../domain/repositories/invitation-code.repository';

@Injectable()
export class SqliteInvitationCodeRepository implements InvitationCodeRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async create(codeHash: string, createdAt: string): Promise<void> {
    this.sqlite.prepare('INSERT INTO invitation_codes (code_hash, created_at) VALUES (?, ?)').run(codeHash, createdAt);
  }

  async createForUser(codeHash: string, createdAt: string, userId: string, limit: number): Promise<boolean> {
    const result = this.sqlite.prepare(`
      INSERT INTO invitation_codes (code_hash, created_at, created_by_user_id)
      SELECT ?, ?, ?
      WHERE (SELECT COUNT(*) FROM invitation_codes WHERE created_by_user_id = ?) < ?
    `).run(codeHash, createdAt, userId, userId, limit);
    return result.changes === 1;
  }

  async countCreatedByUser(userId: string): Promise<number> {
    const row = this.sqlite
      .prepare('SELECT COUNT(*) AS count FROM invitation_codes WHERE created_by_user_id = ?')
      .get(userId) as { count: number };
    return Number(row.count);
  }

  async consume(codeHash: string, usedAt: string): Promise<boolean> {
    const result = this.sqlite
      .prepare('UPDATE invitation_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL')
      .run(usedAt, codeHash);
    return result.changes === 1;
  }
}
