import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../shared/domain/ports/realtime-emitter.port';
import type { UnitOfWorkPort } from '../../../shared/domain/ports/unit-of-work.port';
import {
  Group,
  type GroupChannelSummary,
  type GroupMember,
} from '../domain/entities/group.entity';
import type { InviteCodeGeneratorPort } from '../domain/ports/invite-code-generator.port';
import type {
  GroupRepository,
  GroupWithMemberMeta,
} from '../domain/repositories/group.repository';
import { CreateGroupUseCase } from './use-cases/create-group.use-case';
import { JoinGroupByCodeUseCase } from './use-cases/join-group-by-code.use-case';
import { LeaveGroupUseCase } from './use-cases/leave-group.use-case';

function createInMemoryGroupRepo(): GroupRepository {
  const groups = new Map<string, Group>();
  const members = new Map<string, GroupMember[]>();
  const channels = new Map<string, GroupChannelSummary[]>();

  return {
    createWithDefaultChannels(group, ownerMembership, defaultChannels) {
      groups.set(group.id, group);
      members.set(group.id, [ownerMembership]);
      channels.set(group.id, [...defaultChannels]);
    },
    async findById(groupId) {
      return groups.get(groupId) ?? null;
    },
    async findByInviteCode(code) {
      const norm = Group.normalizeInviteCode(code);
      for (const g of groups.values()) {
        if (g.inviteCode === norm) return g;
      }
      return null;
    },
    async findSummaryForUser(groupId, userId): Promise<GroupWithMemberMeta | null> {
      const g = groups.get(groupId);
      if (!g) return null;
      const list = members.get(groupId) ?? [];
      const me = list.find((m) => m.userId === userId);
      if (!me) return null;
      return { group: g, myRole: me.role, memberCount: list.length };
    },
    async listSummariesForUser(userId) {
      const res: GroupWithMemberMeta[] = [];
      for (const g of groups.values()) {
        const list = members.get(g.id) ?? [];
        const me = list.find((m) => m.userId === userId);
        if (me) res.push({ group: g, myRole: me.role, memberCount: list.length });
      }
      return res;
    },
    async listChannelsForGroup(groupId) {
      return channels.get(groupId) ?? [];
    },
    async findMembership(groupId, userId) {
      return (members.get(groupId) ?? []).find((m) => m.userId === userId) ?? null;
    },
    async listUserGroupIds(userId) {
      const ids: string[] = [];
      for (const [gid, list] of members.entries()) {
        if (list.some((m) => m.userId === userId)) ids.push(gid);
      }
      return ids;
    },
    async listMembers(groupId) {
      return members.get(groupId) ?? [];
    },
    addMemberIfAbsent(member) {
      const list = members.get(member.groupId) ?? [];
      if (!list.some((m) => m.userId === member.userId)) {
        list.push(member);
        members.set(member.groupId, list);
      }
    },
    async removeMember(groupId, userId) {
      const list = members.get(groupId) ?? [];
      const next = list.filter((m) => m.userId !== userId);
      members.set(groupId, next);
      return next.length < list.length;
    },
    async updateInviteCode(groupId, inviteCode, updatedAt) {
      const g = groups.get(groupId);
      if (g) {
        groups.set(
          groupId,
          Group.rehydrate({
            id: g.id,
            name: g.name,
            description: g.description,
            inviteCode,
            ownerId: g.ownerId,
            createdAt: g.createdAt,
            updatedAt,
          }),
        );
      }
    },
  };
}

describe('Groups Use Cases (unit)', () => {
  const uow: UnitOfWorkPort = {
    runInTransaction: async (work) => work(),
  };
  const clock: ClockPort = {
    now: () => new Date('2026-12-23T12:00:00.000Z'),
    nowIso: () => '2026-12-23T12:00:00.000Z',
    nowMs: () => 1798027200000,
  };
  let seq = 0;
  const ids: IdGeneratorPort = {
    generate: () => `00000000-0000-4000-8000-00000000000${++seq}`,
  };
  const inviteGen: InviteCodeGeneratorPort = {
    generate: () => 'VOXA2026',
  };

  it('creates group with OWNER role and default #geral TEXT and Sala Geral VOICE channels', async () => {
    const repo = createInMemoryGroupRepo();
    const realtime = {
      joinUserSocketsToRoom: vi.fn(),
      leaveUserSocketsFromRoom: vi.fn(),
    } as unknown as RealtimeEmitterPort;

    const createGroup = new CreateGroupUseCase(
      repo,
      uow,
      ids,
      clock,
      inviteGen,
      realtime,
      null,
    );

    const res = await createGroup.execute('user-1', { name: 'Dev Squad' });
    expect(res.group.myRole).toBe('OWNER');
    expect(res.group.inviteCode).toBe('VOXA2026');
    expect(res.group.channels).toHaveLength(2);
    expect(res.group.channels.find((c) => c.type === 'TEXT')?.name).toBe('geral');
    expect(res.group.channels.find((c) => c.type === 'VOICE')?.maxParticipants).toBe(10);
    expect(realtime.joinUserSocketsToRoom).toHaveBeenCalledWith(
      'user-1',
      `group:${res.group.id}`,
    );
  });

  it('joins idempotently by invite code, rejects invalid code, and blocks owner from leaving', async () => {
    const repo = createInMemoryGroupRepo();
    const realtime = {
      joinUserSocketsToRoom: vi.fn(),
      leaveUserSocketsFromRoom: vi.fn(),
    } as unknown as RealtimeEmitterPort;

    const createGroup = new CreateGroupUseCase(
      repo,
      uow,
      ids,
      clock,
      inviteGen,
      realtime,
      null,
    );
    const joinGroup = new JoinGroupByCodeUseCase(
      repo,
      uow,
      clock,
      realtime,
      null,
    );
    const leaveGroup = new LeaveGroupUseCase(repo, realtime);

    const created = await createGroup.execute('owner-1', { name: 'Comunidade' });

    await expect(
      joinGroup.execute('member-1', { inviteCode: 'NOPE9999' }),
    ).rejects.toMatchObject({ code: 'INVALID_INVITE_CODE' });

    const firstJoin = await joinGroup.execute('member-1', {
      inviteCode: 'voxa2026',
    });
    expect(firstJoin.group.myRole).toBe('MEMBER');
    expect(firstJoin.group.memberCount).toBe(2);

    const secondJoin = await joinGroup.execute('member-1', {
      inviteCode: 'VOXA2026',
    });
    expect(secondJoin.group.memberCount).toBe(2);

    await expect(
      leaveGroup.execute('owner-1', created.group.id),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      leaveGroup.execute('owner-1', created.group.id),
    ).rejects.toMatchObject({ code: 'OWNER_CANNOT_LEAVE' });
  });
});
