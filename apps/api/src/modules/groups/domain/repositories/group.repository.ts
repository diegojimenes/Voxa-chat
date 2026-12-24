import type { GroupRole } from '../../../../shared/domain/ports/group-membership-checker.port';
import type {
  Group,
  GroupChannelSummary,
  GroupMember,
} from '../entities/group.entity';

export const GROUP_REPOSITORY = Symbol('GROUP_REPOSITORY');

export interface GroupWithMemberMeta {
  group: Group;
  myRole: GroupRole;
  memberCount: number;
}

export interface GroupRepository {
  createWithDefaultChannels(
    group: Group,
    ownerMembership: GroupMember,
    defaultChannels: GroupChannelSummary[],
  ): void;
  findById(groupId: string): Promise<Group | null>;
  findByInviteCode(inviteCode: string): Promise<Group | null>;
  findSummaryForUser(
    groupId: string,
    userId: string,
  ): Promise<GroupWithMemberMeta | null>;
  listSummariesForUser(userId: string): Promise<GroupWithMemberMeta[]>;
  listChannelsForGroup(groupId: string): Promise<GroupChannelSummary[]>;
  findMembership(groupId: string, userId: string): Promise<GroupMember | null>;
  listUserGroupIds(userId: string): Promise<string[]>;
  listMembers(groupId: string): Promise<GroupMember[]>;
  addMemberIfAbsent(member: GroupMember): void;
  removeMember(groupId: string, userId: string): Promise<boolean>;
  updateInviteCode(
    groupId: string,
    inviteCode: string,
    updatedAt: string,
  ): Promise<void>;
  updateSettings?(
    groupId: string,
    input: { name?: string; description?: string | null; avatarMediaKey?: string | null },
    updatedAt: string,
  ): Promise<void>;
  updateMemberRestriction?(
    groupId: string,
    userId: string,
    restrictedUntil: string | null,
  ): Promise<boolean>;
}
