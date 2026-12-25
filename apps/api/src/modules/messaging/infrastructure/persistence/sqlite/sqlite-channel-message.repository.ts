import { Inject, Injectable } from '@nestjs/common';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { ChannelMessage } from '../../../domain/entities/channel-message.entity';
import type {
  MessageAttachment,
  MessageAttachmentType,
} from '../../../domain/entities/message-attachment';
import type {
  ChannelMessagePage,
  ChannelMessageRepository,
  MessageCursor,
} from '../../../domain/repositories/channel-message.repository';

interface ChannelMessageRow {
  id: string;
  channel_id: string;
  author_id: string;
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

function mapAttachment(row: ChannelMessageRow): MessageAttachment | null {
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

function mapRow(row: ChannelMessageRow): ChannelMessage {
  return ChannelMessage.rehydrate({
    id: row.id,
    channelId: row.channel_id,
    authorId: row.author_id,
    content: row.content,
    attachment: mapAttachment(row),
    createdAt: row.created_at,
    editedAt: row.edited_at,
  });
}

@Injectable()
export class SqliteChannelMessageRepository
  implements ChannelMessageRepository
{
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async save(message: ChannelMessage): Promise<void> {
    const att = message.attachment;
    this.sqlite
      .prepare(
        `INSERT INTO channel_messages (
           id, channel_id, author_id, content,
           attachment_type, attachment_media_key, attachment_url,
           attachment_sticker_id, attachment_label, attachment_width, attachment_height,
           created_at, edited_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        message.id,
        message.channelId,
        message.authorId,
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
  }

  async findById(id: string): Promise<ChannelMessage | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM channel_messages WHERE id = ? LIMIT 1')
      .get(id) as ChannelMessageRow | undefined;
    return row ? mapRow(row) : null;
  }

  async updateEdited(message: ChannelMessage): Promise<boolean> {
    const result = this.sqlite
      .prepare(
        `UPDATE channel_messages
         SET content = ?, edited_at = ?
         WHERE id = ? AND author_id = ?`,
      )
      .run(message.content, message.editedAt, message.id, message.authorId);
    return result.changes > 0;
  }

  async deleteById(id: string, authorId: string): Promise<boolean> {
    const result = this.sqlite
      .prepare('DELETE FROM channel_messages WHERE id = ? AND author_id = ?')
      .run(id, authorId);
    return result.changes > 0;
  }

  async listByChannel(
    channelId: string,
    cursor: MessageCursor | null,
    limit: number,
  ): Promise<ChannelMessagePage> {
    const fetchLimit = limit + 1;
    const rows = (
      cursor
        ? this.sqlite
            .prepare(
              `SELECT *
               FROM channel_messages
               WHERE channel_id = ?
                 AND (created_at < ? OR (created_at = ? AND id < ?))
               ORDER BY created_at DESC, id DESC
               LIMIT ?`,
            )
            .all(
              channelId,
              cursor.createdAt,
              cursor.createdAt,
              cursor.id,
              fetchLimit,
            )
        : this.sqlite
            .prepare(
              `SELECT *
               FROM channel_messages
               WHERE channel_id = ?
               ORDER BY created_at DESC, id DESC
               LIMIT ?`,
            )
            .all(channelId, fetchLimit)
    ) as unknown as ChannelMessageRow[];

    const hasMore = rows.length > limit;
    const slice = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: slice.map(mapRow),
      hasMore,
    };
  }
}
