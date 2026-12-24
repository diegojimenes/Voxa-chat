import { Inject, Injectable } from '@nestjs/common';
import type { ChannelType } from '../../../../../shared/domain/ports/channel-access.port';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import { Channel } from '../../../domain/entities/channel.entity';
import type { ChannelRepository } from '../../../domain/repositories/channel.repository';

interface ChannelRow {
  id: string;
  group_id: string;
  name: string;
  type: ChannelType;
  max_participants: number | null;
  created_at: string;
}

function mapRowToChannel(row: ChannelRow): Channel {
  return Channel.rehydrate({
    id: row.id,
    groupId: row.group_id,
    name: row.name,
    type: row.type,
    maxParticipants: row.max_participants,
    createdAt: row.created_at,
  });
}

@Injectable()
export class SqliteChannelRepository implements ChannelRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  async findById(channelId: string): Promise<Channel | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM channels WHERE id = ? LIMIT 1')
      .get(channelId) as ChannelRow | undefined;
    return row ? mapRowToChannel(row) : null;
  }

  async findByGroupAndNameAndType(
    groupId: string,
    name: string,
    type: ChannelType,
  ): Promise<Channel | null> {
    const row = this.sqlite
      .prepare(
        'SELECT * FROM channels WHERE group_id = ? AND lower(name) = lower(?) AND type = ? LIMIT 1',
      )
      .get(groupId, name.trim(), type) as ChannelRow | undefined;
    return row ? mapRowToChannel(row) : null;
  }

  async listByGroupId(groupId: string): Promise<Channel[]> {
    const rows = this.sqlite
      .prepare(
        'SELECT * FROM channels WHERE group_id = ? ORDER BY created_at ASC, name ASC',
      )
      .all(groupId) as unknown as ChannelRow[];
    return rows.map(mapRowToChannel);
  }

  async save(channel: Channel): Promise<void> {
    this.sqlite
      .prepare(
        `INSERT INTO channels (id, group_id, name, type, max_participants, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        channel.id,
        channel.groupId,
        channel.name,
        channel.type,
        channel.maxParticipants,
        channel.createdAt,
      );
  }

  async updateName(channelId: string, name: string): Promise<boolean> {
    const result = this.sqlite
      .prepare('UPDATE channels SET name = ?, updated_at = COALESCE(updated_at, created_at) WHERE id = ?')
      .run(name.trim(), channelId);
    return Number(result.changes) > 0;
  }
}
