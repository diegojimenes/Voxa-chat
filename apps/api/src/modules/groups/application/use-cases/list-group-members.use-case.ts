import type { GroupMembersResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';

export class ListGroupMembersUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly userProfiles: UserProfileReaderPort,
  ) {}

  async execute(userId: string, groupId: string): Promise<GroupMembersResponseDto> {
    const group = await this.groups.findById(groupId);
    if (!group) {
      throw new DomainError('GROUP_NOT_FOUND', 'Grupo nao encontrado.');
    }

    const membership = await this.groups.findMembership(groupId, userId);
    if (!membership) {
      throw new DomainError('FORBIDDEN', 'Voce nao faz parte deste grupo.');
    }

    const members = await this.groups.listMembers(groupId);
    const profiles = await this.userProfiles.findPublicByIds(
      members.map((m) => m.userId),
    );

    const items = members
      .map((m) => {
        const profile = profiles.get(m.userId);
        if (!profile) return null;
        return {
          user: profile,
          role: m.role,
          joinedAt: m.joinedAt,
          restricted: Boolean(m.restrictedUntil && Date.parse(m.restrictedUntil) > Date.now()),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return { items };
  }
}
