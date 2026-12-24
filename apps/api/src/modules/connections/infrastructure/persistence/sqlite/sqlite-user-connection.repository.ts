import { Inject, Injectable } from '@nestjs/common';
import type {
  ConnectionRecordState,
  ConnectionSource,
} from '@voxa/contracts';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import {
  canonicalConnectionPair,
  UserConnection,
} from '../../../domain/entities/user-connection.entity';
import type { UserConnectionRepository } from '../../../domain/repositories/user-connection.repository';

interface UserConnectionRow {
  id: string;
  user_a_id: string;
  user_b_id: string;
  requester_id: string;
  status: ConnectionRecordState;
  source: ConnectionSource;
  declined_by: string | null;
  created_at: string;
  updated_at: string;
  accepted_at: string | null;
}

function mapRow(row: UserConnectionRow): UserConnection {
  return UserConnection.rehydrate({
    id: row.id,
    userAId: row.user_a_id,
    userBId: row.user_b_id,
    requesterId: row.requester_id,
    status: row.status,
    source: row.source,
    declinedBy: row.declined_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    acceptedAt: row.accepted_at,
  });
}

@Injectable()
export class SqliteUserConnectionRepository implements UserConnectionRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async findById(connectionId: string): Promise<UserConnection | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM user_connections WHERE id = ? LIMIT 1')
      .get(connectionId) as UserConnectionRow | undefined;
    return row ? mapRow(row) : null;
  }

  async findByPair(user1: string, user2: string): Promise<UserConnection | null> {
    return this.findByPairSync(user1, user2);
  }

  findByPairSync(user1: string, user2: string): UserConnection | null {
    if (user1 === user2) return null;
    const [userA, userB] = canonicalConnectionPair(user1, user2);
    const row = this.sqlite
      .prepare(
        `SELECT * FROM user_connections
         WHERE user_a_id = ? AND user_b_id = ?
         LIMIT 1`,
      )
      .get(userA, userB) as UserConnectionRow | undefined;
    return row ? mapRow(row) : null;
  }

  async listForUser(userId: string): Promise<UserConnection[]> {
    const rows = this.sqlite
      .prepare(
        `SELECT * FROM user_connections
         WHERE (user_a_id = ? OR user_b_id = ?)
           AND status IN ('ACCEPTED', 'PENDING')
         ORDER BY updated_at DESC`,
      )
      .all(userId, userId) as unknown as UserConnectionRow[];
    return rows.map(mapRow);
  }

  async countAccepted(userId: string): Promise<number> {
    const row = this.sqlite
      .prepare(
        `SELECT COUNT(*) AS count FROM user_connections
         WHERE (user_a_id = ? OR user_b_id = ?) AND status = 'ACCEPTED'`,
      )
      .get(userId, userId) as { count: number } | undefined;
    return Number(row?.count ?? 0);
  }

  saveSync(connection: UserConnection): void {
    this.sqlite
      .prepare(
        `INSERT INTO user_connections (
           id, user_a_id, user_b_id, requester_id,
           status, source, declined_by, created_at, updated_at, accepted_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        connection.id,
        connection.userAId,
        connection.userBId,
        connection.requesterId,
        connection.status,
        connection.source,
        connection.declinedBy,
        connection.createdAt,
        connection.updatedAt,
        connection.acceptedAt,
      );
  }

  updateSync(connection: UserConnection): void {
    this.sqlite
      .prepare(
        `UPDATE user_connections
         SET requester_id = ?,
             status = ?,
             source = ?,
             declined_by = ?,
             updated_at = ?,
             accepted_at = ?
         WHERE id = ?`,
      )
      .run(
        connection.requesterId,
        connection.status,
        connection.source,
        connection.declinedBy,
        connection.updatedAt,
        connection.acceptedAt,
        connection.id,
      );
  }

  deleteByIdSync(connectionId: string): boolean {
    const res = this.sqlite
      .prepare('DELETE FROM user_connections WHERE id = ?')
      .run(connectionId);
    return Number(res.changes) > 0;
  }
}
