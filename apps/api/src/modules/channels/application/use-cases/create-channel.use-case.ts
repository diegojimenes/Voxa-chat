import type { ChannelResponseDto, CreateChannelRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { GroupMembershipCheckerPort } from '../../../../shared/domain/ports/group-membership-checker.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import { Channel } from '../../domain/entities/channel.entity';
import type { ChannelRepository } from '../../domain/repositories/channel.repository';

export class CreateChannelUseCase {
  constructor(
    private readonly channels: ChannelRepository,
    private readonly groupMembership: GroupMembershipCheckerPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    userId: string,
    groupId: string,
    input: CreateChannelRequestDto,
  ): Promise<ChannelResponseDto> {
    const role = await this.groupMembership.getRole(groupId, userId);
    if (!role) {
      throw new DomainError('FORBIDDEN', 'Voce nao faz parte deste grupo.');
    }
    if (role !== 'OWNER') {
      throw new DomainError(
        'FORBIDDEN',
        'Apenas o dono do grupo pode criar novos canais.',
      );
    }

    const channel = Channel.create({
      id: this.idGenerator.generate(),
      groupId,
      name: input.name,
      type: input.type,
      nowIso: this.clock.nowIso(),
    });

    const existing = await this.channels.findByGroupAndNameAndType(
      groupId,
      channel.name,
      channel.type,
    );
    if (existing) {
      throw new DomainError(
        'CHANNEL_NAME_TAKEN',
        'Ja existe um canal com esse nome neste grupo.',
      );
    }

    await this.channels.save(channel);

    return {
      channel: {
        id: channel.id,
        groupId: channel.groupId,
        name: channel.name,
        type: channel.type,
        maxParticipants: channel.maxParticipants,
        activeVoiceCount: 0,
        createdAt: channel.createdAt,
      },
    };
  }
}
