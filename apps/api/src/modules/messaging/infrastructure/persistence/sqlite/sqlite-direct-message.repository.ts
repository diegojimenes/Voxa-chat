import { Inject, Injectable } from '@nestjs/common';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { DirectConversation } from '../../../domain/entities/direct-conversation.entity';
import { DirectMessage } from '../../../domain/entities/direct-message.entity';
import type {
  MessageAttachment,
  MessageAttachmentType,
} from '../../../domain/entities/message-attachment';
import type { MessageCursor } from '../../../domain/repositories/channel-message.repository';
import type {
  DirectConversationWithLastMessage,
  DirectMessagePage,
  DirectMessageRepository,
} from '../../../domain/repositories/direct-message.repository';

interface ConversationRow {
  id: string;
  user_a_id: string;
  user_b_id: string;
  created_at: string;
  last_message_at: string;
}

interface DirectMessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  attachment_type: MessageAttachmentType | null;
  attachment_media_key: string | null;
  attachment_url: string | null;
  attachment_sticker_id: string | null;
  attachment_label: string | null;
  attachment_width: number | null;
  attachment_height: number | null;
  created_at: string;
  edited_at: string | null;
}

function mapConversation(row: ConversationRow): DirectConversation {
  return DirectConversation.rehydrate({
    id: row.id,
    userAId: row.user_a_id,
    userBId: row.user_b_id,
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at,
  });
}

function mapAttachment(row: DirectMessageRow): MessageAttachment | null {
  if (!row.attachment_type) {
    return null;
  }
  return {
    type: row.attachment_type,
    url: row.attachment_url ?? '',
    mediaKey: row.attachment_media_key,
    stickerId: row.attachment_sticker_id,
    label: row.attachment_label,
    width: row.attachment_width !== null ? Number(row.attachment_width) : null,
    height:
      row.attachment_height !== null ? Number(row.attachment_height) : null,
  };
}

function mapMessage(row: DirectMessageRow): DirectMessage {
  return DirectMessage.rehydrate({
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    content: row.content,
    attachment: mapAttachment(row),
    createdAt: row.created_at,
    editedAt: row.edited_at,
  });
}

@Injectable()
export class SqliteDirectMessageRepository implements DirectMessageRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async findById(id: string): Promise<DirectMessage | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM direct_messages WHERE id = ? LIMIT 1')
      .get(id) as DirectMessageRow | undefined;
    return row ? mapMessage(row) : null;
  }

  async updateEdited(message: DirectMessage): Promise<boolean> {
    const result = this.sqlite
      .prepare(
        `UPDATE direct_messages
         SET content = ?, edited_at = ?
         WHERE id = ? AND sender_id = ?`,
      )
      .run(message.content, message.editedAt, message.id, message.senderId);
    return result.changes > 0;
  }

  deleteById(id: string, senderId: string): Promise<boolean> {
    const result = this.sqlite
      .prepare('DELETE FROM direct_messages WHERE id = ? AND sender_id = ?')
      .run(id, senderId);
    return Promise.resolve(result.changes > 0);
  }

  async findConversationById(
    conversationId: string,
  ): Promise<DirectConversation | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM direct_conversations WHERE id = ? LIMIT 1')
      .get(conversationId) as ConversationRow | undefined;
    return row ? mapConversation(row) : null;
  }

  async findConversationByPair(
    user1: string,
    user2: string,
  ): Promise<DirectConversation | null> {
    const [userA, userB] = user1 < user2 ? [user1, user2] : [user2, user1];
    const row = this.sqlite
      .prepare(
        'SELECT * FROM direct_conversations WHERE user_a_id = ? AND user_b_id = ? LIMIT 1',
      )
      .get(userA, userB) as ConversationRow | undefined;
    return row ? mapConversation(row) : null;
  }

  countMessagesBySenderSync(conversationId: string, senderId: string): number {
    const row = this.sqlite
      .prepare(
        'SELECT COUNT(*) AS count FROM direct_messages WHERE conversation_id = ? AND sender_id = ?',
      )
      .get(conversationId, senderId) as { count: number } | undefined;
    return Number(row?.count ?? 0);
  }

  findOrCreateConversationSync(
    candidate: DirectConversation,
  ): DirectConversationWithLastMessage {
    this.sqlite
      .prepare(
        `INSERT OR IGNORE INTO direct_conversations (id, user_a_id, user_b_id, created_at, last_message_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        candidate.id,
        candidate.userAId,
        candidate.userBId,
        candidate.createdAt,
        candidate.lastMessageAt,
      );

    const row = this.sqlite
      .prepare(
        'SELECT * FROM direct_conversations WHERE user_a_id = ? AND user_b_id = ? LIMIT 1',
      )
      .get(candidate.userAId, candidate.userBId) as unknown as ConversationRow;

    const lastMsgRow = this.sqlite
      .prepare(
        `SELECT * FROM direct_messages
         WHERE conversation_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 1`,
      )
      .get(row.id) as DirectMessageRow | undefined;

    return {
      conversation: mapConversation(row),
      lastMessage: lastMsgRow ? mapMessage(lastMsgRow) : null,
    };
  }

  async listConversationsForUser(
    userId: string,
  ): Promise<DirectConversationWithLastMessage[]> {
    const convRows = this.sqlite
      .prepare(
        `SELECT * FROM direct_conversations
         WHERE user_a_id = ? OR user_b_id = ?
         ORDER BY last_message_at DESC, id DESC`,
      )
      .all(userId, userId) as unknown as ConversationRow[];

    const stmtLastMsg = this.sqlite.prepare(
      `SELECT * FROM direct_messages
       WHERE conversation_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
    );

    return convRows.map((row) => {
      const lastMsgRow = stmtLastMsg.get(row.id) as
        | DirectMessageRow
        | undefined;
      return {
        conversation: mapConversation(row),
        lastMessage: lastMsgRow ? mapMessage(lastMsgRow) : null,
      };
    });
  }

  saveMessageAndTouchConversationSync(
    message: DirectMessage,
    lastMessageAt: string,
  ): void {
    const att = message.attachment;
    this.sqlite
      .prepare(
        `INSERT INTO direct_messages (
           id, conversation_id, sender_id, content,
           attachment_type, attachment_media_key, attachment_url,
           attachment_sticker_id, attachment_label, attachment_width, attachment_height,
           created_at, edited_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        message.id,
        message.conversationId,
        message.senderId,
        message.content,
        att?.type ?? null,
        att?.mediaKey ?? null,
        att?.url ?? null,
        att?.stickerId ?? null,
        att?.label ?? null,
        att?.width ?? null,
        att?.height ?? null,
        message.createdAt,
        message.editedAt,
      );

    this.sqlite
      .prepare(
        'UPDATE direct_conversations SET last_message_at = ? WHERE id = ?',
      )
      .run(lastMessageAt, message.conversationId);
  }

  async listMessages(
    conversationId: string,
    cursor: MessageCursor | null,
    limit: number,
  ): Promise<DirectMessagePage> {
    const fetchLimit = limit + 1;
    const rows = (
      cursor
        ? this.sqlite
            .prepare(
              `SELECT * FROM direct_messages
               WHERE conversation_id = ?
                 AND (created_at < ? OR (created_at = ? AND id < ?))
               ORDER BY created_at DESC, id DESC
               LIMIT ?`,
            )
            .all(
              conversationId,
              cursor.createdAt,
              cursor.createdAt,
              cursor.id,
              fetchLimit,
            )
        : this.sqlite
            .prepare(
              `SELECT * FROM direct_messages
               WHERE conversation_id = ?
               ORDER BY created_at DESC, id DESC
               LIMIT ?`,
            )
            .all(conversationId, fetchLimit)
    ) as unknown as DirectMessageRow[];

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: slice.map(mapMessage),
      hasMore,
    };
  }
}
