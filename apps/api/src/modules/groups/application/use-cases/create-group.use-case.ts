import type { CreateGroupRequestDto, GroupDetailsResponseDto } from '@voxa/contracts';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { VoiceOccupancyReaderPort } from '../../../../shared/domain/ports/voice-occupancy-reader.port';
import {
  Group,
  type GroupChannelSummary,
  type GroupMember,
} from '../../domain/entities/group.entity';
import type { InviteCodeGeneratorPort } from '../../domain/ports/invite-code-generator.port';
import type { GroupRepository } from '../../domain/repositories/group.repository';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import { toGroupDetailsDto } from './group-dto.mapper';

export class CreateGroupUseCase {
  constructor(
    private readonly groups: GroupRepository,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly inviteCodeGenerator: InviteCodeGeneratorPort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly voiceOccupancy: VoiceOccupancyReaderPort | null,
    private readonly mediaAssets: MediaAssetReaderPort | null = null,
  ) {}

  async execute(
    userId: string,
    input: CreateGroupRequestDto,
  ): Promise<GroupDetailsResponseDto> {
    let inviteCode = this.inviteCodeGenerator.generate();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const existing = await this.groups.findByInviteCode(inviteCode);
      if (!existing) break;
      inviteCode = this.inviteCodeGenerator.generate();
    }

    const nowIso = this.clock.nowIso();
    const groupId = this.idGenerator.generate();
    const group = Group.create({
      id: groupId,
      name: input.name,
      description: input.description,
      inviteCode,
      ownerId: userId,
      nowIso,
    });

    const ownerMembership: GroupMember = {
      groupId,
      userId,
      role: 'OWNER',
      joinedAt: nowIso,
    };

    const defaultChannels: GroupChannelSummary[] = [
      {
        id: this.idGenerator.generate(),
        groupId,
        name: 'geral',
        type: 'TEXT',
        maxParticipants: null,
        createdAt: nowIso,
      },
      {
        id: this.idGenerator.generate(),
        groupId,
        name: 'Sala Geral',
        type: 'VOICE',
        maxParticipants: 10,
        createdAt: nowIso,
      },
    ];

    await this.unitOfWork.runInTransaction(() => {
      this.groups.createWithDefaultChannels(group, ownerMembership, defaultChannels);
    });

    this.realtime.joinUserSocketsToRoom(userId, `group:${group.id}`);

    return {
      group: toGroupDetailsDto(
        { group, myRole: 'OWNER', memberCount: 1 },
        defaultChannels,
        this.voiceOccupancy,
        this.mediaAssets,
      ),
    };
  }
}
