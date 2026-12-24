import { Inject, Injectable } from '@nestjs/common';
import type {
  GroupMembershipCheckerPort,
  GroupRole,
} from '../../../../shared/domain/ports/group-membership-checker.port';
import {
  GROUP_REPOSITORY,
  type GroupRepository,
} from '../../domain/repositories/group.repository';

@Injectable()
export class GroupMembershipCheckerAdapter
  implements GroupMembershipCheckerPort
{
  constructor(
    @Inject(GROUP_REPOSITORY) private readonly groups: GroupRepository,
  ) {}

  async isMember(groupId: string, userId: string): Promise<boolean> {
    const member = await this.groups.findMembership(groupId, userId);
    return member !== null;
  }

  async getRole(groupId: string, userId: string): Promise<GroupRole | null> {
    const member = await this.groups.findMembership(groupId, userId);
    return member ? member.role : null;
  }

  async listUserGroupIds(userId: string): Promise<string[]> {
    return this.groups.listUserGroupIds(userId);
  }

  async isRestricted(groupId: string, userId: string): Promise<boolean> {
    const member = await this.groups.findMembership(groupId, userId);
    return Boolean(member?.restrictedUntil && Date.parse(member.restrictedUntil) > Date.now());
  }
}
