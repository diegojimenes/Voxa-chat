import type { GroupDetailsResponseDto, JoinGroupRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { VoiceOccupancyReaderPort } from '../../../../shared/domain/ports/voice-occupancy-reader.port';
import { Group } from '../../domain/entities/group.entity';
import type { GroupRepository } from '../../domain/repositories/group.repository';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import { toGroupDetailsDto } from './group-dto.mapper';

export class JoinGroupByCodeUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly clock: ClockPort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly voiceOccupancy: VoiceOccupancyReaderPort | null,
    private readonly mediaAssets: MediaAssetReaderPort | null = null,
  ) {}

  async execute(
    userId: string,
    input: JoinGroupRequestDto,
  ): Promise<GroupDetailsResponseDto> {
    const normalizedCode = Group.normalizeInviteCode(input.inviteCode);
    const group = await this.groups.findByInviteCode(normalizedCode);
    if (!group) {
      throw new DomainError(
        'INVALID_INVITE_CODE',
        'Codigo de convite invalido ou expirado.',
      );
    }

    const nowIso = this.clock.nowIso();
    await this.unitOfWork.runInTransaction(() => {
      this.groups.addMemberIfAbsent({
        groupId: group.id,
        userId,
        role: 'MEMBER',
        joinedAt: nowIso,
      });
    });

    this.realtime.joinUserSocketsToRoom(userId, `group:${group.id}`);

    const summary = await this.groups.findSummaryForUser(group.id, userId);
    if (!summary) {
      throw new DomainError('GROUP_NOT_FOUND', 'Grupo nao encontrado.');
    }
    const channels = await this.groups.listChannelsForGroup(group.id);

    return {
      group: toGroupDetailsDto(summary, channels, this.voiceOccupancy, this.mediaAssets),
    };
  }
}
