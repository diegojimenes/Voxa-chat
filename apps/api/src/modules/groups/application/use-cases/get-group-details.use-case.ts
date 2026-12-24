import type { GroupDetailsResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { VoiceOccupancyReaderPort } from '../../../../shared/domain/ports/voice-occupancy-reader.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import { toGroupDetailsDto } from './group-dto.mapper';

export class GetGroupDetailsUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly voiceOccupancy: VoiceOccupancyReaderPort | null,
    private readonly mediaAssets: MediaAssetReaderPort | null = null,
  ) {}

  async execute(userId: string, groupId: string): Promise<GroupDetailsResponseDto> {
    const group = await this.groups.findById(groupId);
    if (!group) {
      throw new DomainError('GROUP_NOT_FOUND', 'Grupo nao encontrado.');
    }

    const summary = await this.groups.findSummaryForUser(groupId, userId);
    if (!summary) {
      throw new DomainError('FORBIDDEN', 'Voce nao faz parte deste grupo.');
    }

    const channels = await this.groups.listChannelsForGroup(groupId);
    return {
      group: toGroupDetailsDto(summary, channels, this.voiceOccupancy, this.mediaAssets),
    };
  }
}
