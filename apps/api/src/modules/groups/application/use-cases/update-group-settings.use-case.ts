import type { GroupDetailsResponseDto, UpdateGroupRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';
import { toGroupDetailsDto } from './group-dto.mapper';

export class UpdateGroupSettingsUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly clock: ClockPort,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly voiceOccupancy = null,
  ) {}

  async execute(userId: string, groupId: string, input: UpdateGroupRequestDto): Promise<GroupDetailsResponseDto> {
    const group = await this.groups.findById(groupId);
    const membership = await this.groups.findMembership(groupId, userId);
    if (!group) throw new DomainError('GROUP_NOT_FOUND', 'Grupo nao encontrado.');
    if (!membership || membership.role !== 'OWNER') {
      throw new DomainError('FORBIDDEN', 'Apenas o dono do grupo pode alterar suas configuracoes.');
    }
    if (input.avatarMediaKey !== undefined && input.avatarMediaKey !== null) {
      const asset = await this.mediaAssets.findByKey(input.avatarMediaKey);
      if (!asset || asset.ownerId !== userId || asset.purpose !== 'space') {
        throw new DomainError('MEDIA_NOT_OWNED', 'A imagem do espaco nao pertence a voce.');
      }
    }
    if (!this.groups.updateSettings) throw new DomainError('INTERNAL_SERVER_ERROR', 'Repositorio sem suporte a configuracoes.');
    await this.groups.updateSettings(groupId, input, this.clock.nowIso());
    const updated = await this.groups.findById(groupId);
    const summary = await this.groups.findSummaryForUser(groupId, userId);
    if (!updated || !summary) throw new DomainError('NOT_FOUND', 'Espaco nao encontrado.');
    const channels = await this.groups.listChannelsForGroup(groupId);
    return { group: toGroupDetailsDto(summary, channels, this.voiceOccupancy, this.mediaAssets) };
  }
}
