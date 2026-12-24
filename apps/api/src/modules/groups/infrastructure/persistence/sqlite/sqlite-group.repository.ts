import { Inject, Injectable } from '@nestjs/common';
import type { ChannelType } from '../../../../../shared/domain/ports/channel-access.port';
import type { GroupRole } from '../../../../../shared/domain/ports/group-membership-checker.port';
import { SqliteClient } from '../../../../../shared/infrastructure/database/sqlite/sqlite.client';
import {
  Group,
  type GroupChannelSummary,
  type GroupMember,
} from '../../../domain/entities/group.entity';
import type {
  GroupRepository,
  GroupWithMemberMeta,
} from '../../../domain/repositories/group.repository';

interface GroupRow {
  id: string;
  name: string;
  description: string | null;
  invite_code: string;
  owner_id: string;
  avatar_media_key: string | null;
  created_at: string;
  updated_at: string;
}

interface GroupWithMetaRow extends GroupRow {
  my_role: GroupRole;
  member_count: number;
}

interface GroupMemberRow {
  group_id: string;
  user_id: string;
  role: GroupRole;
  joined_at: string;
  restricted_until: string | null;
}

interface ChannelRow {
  id: string;
  group_id: string;
  name: string;
  type: ChannelType;
  max_participants: number | null;
  created_at: string;
}

function mapRowToGroup(row: GroupRow): Group {
  return Group.rehydrate({
    id: row.id,
    name: row.name,
    description: row.description,
    inviteCode: row.invite_code,
    ownerId: row.owner_id,
    avatarMediaKey: row.avatar_media_key ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

@Injectable()
export class SqliteGroupRepository implements GroupRepository {
  constructor(@Inject(SqliteClient) private readonly sqlite: SqliteClient) {}

  createWithDefaultChannels(
    group: Group,
    ownerMembership: GroupMember,
    defaultChannels: GroupChannelSummary[],
  ): void {
    this.sqlite
      .prepare(
        `INSERT INTO groups (id, name, description, invite_code, owner_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        group.id,
        group.name,
        group.description,
        group.inviteCode,
        group.ownerId,
        group.createdAt,
        group.updatedAt,
      );

    this.sqlite
      .prepare(
        `INSERT INTO group_members (group_id, user_id, role, joined_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        ownerMembership.groupId,
        ownerMembership.userId,
        ownerMembership.role,
        ownerMembership.joinedAt,
      );

    const insertChannel = this.sqlite.prepare(
      `INSERT INTO channels (id, group_id, name, type, max_participants, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );

    for (const channel of defaultChannels) {
      insertChannel.run(
        channel.id,
        channel.groupId,
        channel.name,
        channel.type,
        channel.maxParticipants,
        channel.createdAt,
      );
    }
  }

  async findById(groupId: string): Promise<Group | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM groups WHERE id = ? LIMIT 1')
      .get(groupId) as GroupRow | undefined;
    return row ? mapRowToGroup(row) : null;
  }

  async findByInviteCode(inviteCode: string): Promise<Group | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM groups WHERE invite_code = ? LIMIT 1')
      .get(Group.normalizeInviteCode(inviteCode)) as GroupRow | undefined;
    return row ? mapRowToGroup(row) : null;
  }

  async findSummaryForUser(
    groupId: string,
    userId: string,
  ): Promise<GroupWithMemberMeta | null> {
    const row = this.sqlite
      .prepare(
        `SELECT g.*,
                gm.role AS my_role,
                (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) AS member_count
         FROM groups g
         INNER JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = ?
         WHERE g.id = ?
         LIMIT 1`,
      )
      .get(userId, groupId) as GroupWithMetaRow | undefined;

    if (!row) return null;
    return {
      group: mapRowToGroup(row),
      myRole: row.my_role,
      memberCount: Number(row.member_count),
    };
  }

  async listSummariesForUser(userId: string): Promise<GroupWithMemberMeta[]> {
    const rows = this.sqlite
      .prepare(
        `SELECT g.*,
                gm.role AS my_role,
                (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) AS member_count
         FROM groups g
         INNER JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = ?
         ORDER BY g.created_at ASC, g.name ASC`,
      )
      .all(userId) as unknown as GroupWithMetaRow[];

    return rows.map((row) => ({
      group: mapRowToGroup(row),
      myRole: row.my_role,
      memberCount: Number(row.member_count),
    }));
  }

  async listChannelsForGroup(groupId: string): Promise<GroupChannelSummary[]> {
    const rows = this.sqlite
      .prepare(
        `SELECT id, group_id, name, type, max_participants, created_at
         FROM channels
         WHERE group_id = ?
         ORDER BY created_at ASC, name ASC`,
      )
      .all(groupId) as unknown as ChannelRow[];

    return rows.map((row) => ({
      id: row.id,
      groupId: row.group_id,
      name: row.name,
      type: row.type,
      maxParticipants: row.max_participants,
      createdAt: row.created_at,
    }));
  }

  async findMembership(
    groupId: string,
    userId: string,
  ): Promise<GroupMember | null> {
    const row = this.sqlite
      .prepare(
        'SELECT group_id, user_id, role, joined_at, restricted_until FROM group_members WHERE group_id = ? AND user_id = ? LIMIT 1',
      )
      .get(groupId, userId) as GroupMemberRow | undefined;

    if (!row) return null;
    return {
      groupId: row.group_id,
      userId: row.user_id,
      role: row.role,
      joinedAt: row.joined_at,
      restrictedUntil: row.restricted_until,
    };
  }

  async listUserGroupIds(userId: string): Promise<string[]> {
    const rows = this.sqlite
      .prepare('SELECT group_id FROM group_members WHERE user_id = ?')
      .all(userId) as Array<{ group_id: string }>;
    return rows.map((r) => r.group_id);
  }

  async listMembers(groupId: string): Promise<GroupMember[]> {
    const rows = this.sqlite
      .prepare(
        `SELECT group_id, user_id, role, joined_at, restricted_until
         FROM group_members
         WHERE group_id = ?
         ORDER BY CASE WHEN role = 'OWNER' THEN 0 ELSE 1 END, joined_at ASC`,
      )
      .all(groupId) as unknown as GroupMemberRow[];

    return rows.map((row) => ({
      groupId: row.group_id,
      userId: row.user_id,
      role: row.role,
      joinedAt: row.joined_at,
      restrictedUntil: row.restricted_until,
    }));
  }

  addMemberIfAbsent(member: GroupMember): void {
    this.sqlite
      .prepare(
        `INSERT OR IGNORE INTO group_members (group_id, user_id, role, joined_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(member.groupId, member.userId, member.role, member.joinedAt);
  }

  async removeMember(groupId: string, userId: string): Promise<boolean> {
    const res = this.sqlite
      .prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?')
      .run(groupId, userId);
    return Number(res.changes) > 0;
  }

  async updateInviteCode(
    groupId: string,
    inviteCode: string,
    updatedAt: string,
  ): Promise<void> {
    this.sqlite
      .prepare('UPDATE groups SET invite_code = ?, updated_at = ? WHERE id = ?')
      .run(Group.normalizeInviteCode(inviteCode), updatedAt, groupId);
  }

  async updateSettings(
    groupId: string,
    input: { name?: string; description?: string | null; avatarMediaKey?: string | null },
    updatedAt: string,
  ): Promise<void> {
    const current = await this.findById(groupId);
    if (!current) return;
    this.sqlite
      .prepare(
        'UPDATE groups SET name = ?, description = ?, avatar_media_key = ?, updated_at = ? WHERE id = ?',
      )
      .run(
        input.name ?? current.name,
        input.description === undefined ? current.description : input.description,
        input.avatarMediaKey === undefined ? current.avatarMediaKey : input.avatarMediaKey,
        updatedAt,
        groupId,
      );
  }

  async updateMemberRestriction(
    groupId: string,
    userId: string,
    restrictedUntil: string | null,
  ): Promise<boolean> {
    const result = this.sqlite
      .prepare('UPDATE group_members SET restricted_until = ? WHERE group_id = ? AND user_id = ?')
      .run(restrictedUntil, groupId, userId);
    return Number(result.changes) > 0;
  }
}
