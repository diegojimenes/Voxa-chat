export const GROUP_MEMBERSHIP_CHECKER_PORT = Symbol('GROUP_MEMBERSHIP_CHECKER_PORT');

export type GroupRole = 'OWNER' | 'MEMBER';

export interface GroupMembershipCheckerPort {
  isMember(groupId: string, userId: string): Promise<boolean>;
  getRole(groupId: string, userId: string): Promise<GroupRole | null>;
  listUserGroupIds(userId: string): Promise<string[]>;
  isRestricted?(groupId: string, userId: string): Promise<boolean>;
}
