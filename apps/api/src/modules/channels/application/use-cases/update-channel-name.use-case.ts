import type { ChannelResponseDto, UpdateChannelRequestDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { GroupMembershipCheckerPort } from '../../../../shared/domain/ports/group-membership-checker.port';
import type { ChannelRepository } from '../../domain/repositories/channel.repository';

export class UpdateChannelNameUseCase {
  constructor(
    private readonly channels: ChannelRepository,
    private readonly groupMembership: GroupMembershipCheckerPort,
  ) {}

  async execute(userId: string, channelId: string, input: UpdateChannelRequestDto): Promise<ChannelResponseDto> {
    const channel = await this.channels.findById(channelId);
    if (!channel) throw new DomainError('CHANNEL_NOT_FOUND', 'Canal nao encontrado.');
    const role = await this.groupMembership.getRole(channel.groupId, userId);
    if (role !== 'OWNER') throw new DomainError('FORBIDDEN', 'Apenas o dono do espaco pode renomear canais.');
    const duplicate = await this.channels.findByGroupAndNameAndType(channel.groupId, input.name, channel.type);
    if (duplicate && duplicate.id !== channelId) throw new DomainError('CHANNEL_NAME_TAKEN', 'Ja existe um canal com esse nome neste grupo.');
    if (!this.channels.updateName) throw new DomainError('INTERNAL_SERVER_ERROR', 'Repositorio sem suporte a renomeacao.');
    await this.channels.updateName(channelId, input.name);
    const updated = await this.channels.findById(channelId);
    if (!updated) throw new DomainError('CHANNEL_NOT_FOUND', 'Canal nao encontrado.');
    return { channel: { id: updated.id, groupId: updated.groupId, name: updated.name, type: updated.type, maxParticipants: updated.maxParticipants, activeVoiceCount: 0, createdAt: updated.createdAt } };
  }
}
