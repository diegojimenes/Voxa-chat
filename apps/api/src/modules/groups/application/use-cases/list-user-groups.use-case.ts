import type { GroupListResponseDto } from '@voxa/contracts';
import type { GroupRepository } from '../../domain/repositories/group.repository';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import { toGroupSummaryDto } from './group-dto.mapper';

export class ListUserGroupsUseCase {
  constructor(private readonly groups: GroupRepository, private readonly mediaAssets: MediaAssetReaderPort | null = null) {}

  async execute(userId: string): Promise<GroupListResponseDto> {
    const items = await this.groups.listSummariesForUser(userId);
    return {
      items: items.map((item) => toGroupSummaryDto(item, this.mediaAssets)),
    };
  }
}
