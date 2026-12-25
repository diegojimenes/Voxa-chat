import { Inject, Injectable } from '@nestjs/common';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import type { MessageReactionSummaryDto } from '@voxa/contracts';
import type {
  MessageReactionRepository,
  ReactionMessageType,
} from '../../../domain/repositories/message-reaction.repository';

interface ReactionRow {
  message_id: string;
  emoji: string;
  count: number;
  reacted_by_me: number;
}

@Injectable()
export class SqliteMessageReactionRepository implements MessageReactionRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async toggle(
    messageType: ReactionMessageType,
    messageId: string,
    userId: string,
    emoji: string,
    createdAt: string,
  ): Promise<MessageReactionSummaryDto[]> {
    const existing = this.sqlite.prepare(
      `SELECT 1 FROM message_reactions
       WHERE message_type = ? AND message_id = ? AND user_id = ? AND emoji = ?`,
    ).get(messageType, messageId, userId, emoji);
    if (existing) {
      this.sqlite.prepare(
        `DELETE FROM message_reactions
         WHERE message_type = ? AND message_id = ? AND user_id = ? AND emoji = ?`,
      ).run(messageType, messageId, userId, emoji);
    } else {
      this.sqlite.prepare(
        `INSERT INTO message_reactions (message_type, message_id, user_id, emoji, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(messageType, messageId, userId, emoji, createdAt);
    }
    return this.listOne(messageType, messageId, userId);
  }

  async listForMessages(
    messageType: ReactionMessageType,
    messageIds: string[],
    userId: string,
  ): Promise<Map<string, MessageReactionSummaryDto[]>> {
    const result = new Map<string, MessageReactionSummaryDto[]>();
    for (const messageId of messageIds) {
      result.set(messageId, await this.listOne(messageType, messageId, userId));
    }
    return result;
  }

  private async listOne(
    messageType: ReactionMessageType,
    messageId: string,
    userId: string,
  ): Promise<MessageReactionSummaryDto[]> {
    const rows = this.sqlite.prepare(
      `SELECT message_id, emoji, COUNT(*) AS count,
              MAX(CASE WHEN user_id = ? THEN 1 ELSE 0 END) AS reacted_by_me
       FROM message_reactions
       WHERE message_type = ? AND message_id = ?
       GROUP BY message_id, emoji
       ORDER BY MIN(created_at) ASC, emoji ASC`,
    ).all(userId, messageType, messageId) as unknown as ReactionRow[];
    return rows.map((row) => ({
      emoji: row.emoji,
      count: Number(row.count),
      reactedByMe: Number(row.reacted_by_me) === 1,
    }));
  }
}
