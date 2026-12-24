import { Inject, Injectable } from '@nestjs/common';
import { SqliteClient } from '../database/sqlite/sqlite.client';

export interface PresenceAudience {
  groupIds: string[];
  peerUserIds: string[];
}

@Injectable()
export class SqlitePresenceAudienceService {
  constructor(
    @Inject(SqliteClient)
    private readonly sqlite: SqliteClient,
  ) {}

  getAudienceForUser(userId: string): PresenceAudience {
    const groupIds: string[] = [];
    const peerSet = new Set<string>();

    try {
      const groupRows = this.sqlite
        .prepare('SELECT group_id FROM group_members WHERE user_id = ?')
        .all(userId) as Array<{ group_id: string }>;
      for (const row of groupRows) {
        if (row.group_id) {
          groupIds.push(row.group_id);
        }
      }
    } catch {
      // Ignore if table not initialized in minimal tests
    }

    try {
      const connRows = this.sqlite
        .prepare(
          `SELECT user_a_id, user_b_id FROM user_connections
           WHERE status = 'ACCEPTED' AND (user_a_id = ? OR user_b_id = ?)`,
        )
        .all(userId, userId) as Array<{ user_a_id: string; user_b_id: string }>;
      for (const row of connRows) {
        const peerId = row.user_a_id === userId ? row.user_b_id : row.user_a_id;
        if (peerId && peerId !== userId) {
          peerSet.add(peerId);
        }
      }
    } catch {
      // Ignore if table not initialized
    }

    try {
      const dmRows = this.sqlite
        .prepare(
          `SELECT user_a_id, user_b_id FROM direct_conversations
           WHERE user_a_id = ? OR user_b_id = ?`,
        )
        .all(userId, userId) as Array<{ user_a_id: string; user_b_id: string }>;
      for (const row of dmRows) {
        const peerId = row.user_a_id === userId ? row.user_b_id : row.user_a_id;
        if (peerId && peerId !== userId) {
          peerSet.add(peerId);
        }
      }
    } catch {
      // Ignore if table not initialized
    }

    return {
      groupIds,
      peerUserIds: Array.from(peerSet),
    };
  }
}
