import type { ChannelListResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { GroupMembershipCheckerPort } from '../../../../shared/domain/ports/group-membership-checker.port';
import type { VoiceOccupancyReaderPort } from '../../../../shared/domain/ports/voice-occupancy-reader.port';
import type { ChannelRepository } from '../../domain/repositories/channel.repository';

export class ListGroupChannelsUseCase {
  constructor(
    private readonly channels: ChannelRepository,
    private readonly groupMembership: GroupMembershipCheckerPort,
    private readonly voiceOccupancy: VoiceOccupancyReaderPort | null,
  ) {}

  async execute(userId: string, groupId: string): Promise<ChannelListResponseDto> {
    const isMember = await this.groupMembership.isMember(groupId, userId);
    if (!isMember) {
      throw new DomainError('FORBIDDEN', 'Voce nao faz parte deste grupo.');
    }

    const list = await this.channels.listByGroupId(groupId);
    const voiceIds = list.filter((c) => c.type === 'VOICE').map((c) => c.id);
    const counts =
      this.voiceOccupancy && voiceIds.length > 0
        ? this.voiceOccupancy.getCountsByChannelIds(voiceIds)
        : new Map<string, number>();

    return {
      items: list.map((c) => ({
        id: c.id,
        groupId: c.groupId,
        name: c.name,
        type: c.type,
        maxParticipants: c.maxParticipants,
        activeVoiceCount: c.type === 'VOICE' ? (counts.get(c.id) ?? 0) : 0,
        createdAt: c.createdAt,
      })),
    };
  }
}
