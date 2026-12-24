import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type {
  ChannelAccessInfo,
  ChannelAccessPort,
  ChannelType,
} from '../../../../shared/domain/ports/channel-access.port';
import {
  GROUP_MEMBERSHIP_CHECKER_PORT,
  type GroupMembershipCheckerPort,
} from '../../../../shared/domain/ports/group-membership-checker.port';
import {
  CHANNEL_REPOSITORY,
  type ChannelRepository,
} from '../../domain/repositories/channel.repository';

@Injectable()
export class ChannelAccessAdapter implements ChannelAccessPort {
  constructor(
    @Inject(CHANNEL_REPOSITORY)
    private readonly channels: ChannelRepository,
    @Inject(GROUP_MEMBERSHIP_CHECKER_PORT)
    private readonly groupMembership: GroupMembershipCheckerPort,
  ) {}

  async findChannelById(channelId: string): Promise<ChannelAccessInfo | null> {
    const channel = await this.channels.findById(channelId);
    if (!channel) return null;
    return {
      id: channel.id,
      groupId: channel.groupId,
      name: channel.name,
      type: channel.type,
      maxParticipants: channel.maxParticipants,
    };
  }

  async assertChannelAccess(
    channelId: string,
    userId: string,
    expectedType?: ChannelType,
  ): Promise<ChannelAccessInfo> {
    const channel = await this.channels.findById(channelId);
    if (!channel) {
      throw new DomainError('CHANNEL_NOT_FOUND', 'Canal nao encontrado.');
    }

    const isMember = await this.groupMembership.isMember(channel.groupId, userId);
    if (!isMember) {
      throw new DomainError(
        'FORBIDDEN',
        'Voce nao tem permissao para acessar este canal.',
      );
    }

    if (this.groupMembership.isRestricted && await this.groupMembership.isRestricted(channel.groupId, userId)) {
      throw new DomainError('FORBIDDEN', 'Suas acoes estao temporariamente restritas neste espaco.');
    }

    if (expectedType && channel.type !== expectedType) {
      throw new DomainError(
        'INVALID_CHANNEL_TYPE',
        `Este canal nao e do tipo ${expectedType}.`,
      );
    }

    return {
      id: channel.id,
      groupId: channel.groupId,
      name: channel.name,
      type: channel.type,
      maxParticipants: channel.maxParticipants,
    };
  }
}
