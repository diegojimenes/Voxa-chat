import type { MessageReactionsResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ChannelAccessPort } from '../../../../shared/domain/ports/channel-access.port';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { ChannelMessageRepository } from '../../domain/repositories/channel-message.repository';
import type { MessageReactionRepository } from '../../domain/repositories/message-reaction.repository';

export class ToggleChannelReactionUseCase {
  constructor(
    private readonly reactions: MessageReactionRepository,
    private readonly channelAccess: ChannelAccessPort,
    private readonly clock: ClockPort,
    private readonly channelMessages: ChannelMessageRepository,
  ) {}

  async execute(userId: string, channelId: string, messageId: string, emoji: string): Promise<MessageReactionsResponseDto> {
    await this.channelAccess.assertChannelAccess(channelId, userId, 'TEXT');
    const message = await this.channelMessages.findById(messageId);
    if (!message || message.channelId !== channelId) {
      throw new DomainError('NOT_FOUND', 'Mensagem nao encontrada.');
    }
    return {
      messageId,
      reactions: await this.reactions.toggle('CHANNEL', messageId, userId, emoji, this.clock.nowIso()),
    };
  }

}
