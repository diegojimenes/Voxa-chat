import type { GroupListResponseDto } from '@voxa/contracts';
import type { GroupRepository } from '../../domain/repositories/group.repository';
import { toGroupSummaryDto } from './group-dto.mapper';

export class ListUserGroupsUseCase {
  constructor(private readonly groups: GroupRepository) {}

  async execute(userId: string): Promise<GroupListResponseDto> {
    const items = await this.groups.listSummariesForUser(userId);
    return {
      items: items.map((item) => toGroupSummaryDto(item)),
    };
  }
}
