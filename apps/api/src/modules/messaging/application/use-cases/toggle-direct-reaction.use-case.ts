import type { MessageReactionsResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { DirectMessageRepository } from '../../domain/repositories/direct-message.repository';
import type { MessageReactionRepository } from '../../domain/repositories/message-reaction.repository';

export class ToggleDirectReactionUseCase {
  constructor(
    private readonly reactions: MessageReactionRepository,
    private readonly directMessages: DirectMessageRepository,
    private readonly clock: ClockPort,
  ) {}

  async execute(userId: string, conversationId: string, messageId: string, emoji: string): Promise<MessageReactionsResponseDto> {
    const conversation = await this.directMessages.findConversationById(conversationId);
    if (!conversation) throw new DomainError('CONVERSATION_NOT_FOUND', 'Conversa direta nao encontrada.');
    if (!conversation.hasParticipant(userId)) throw new DomainError('FORBIDDEN', 'Voce nao participa desta conversa direta.');
    const message = await this.directMessages.findById(messageId);
    if (!message || message.conversationId !== conversationId) {
      throw new DomainError('NOT_FOUND', 'Mensagem nao encontrada.');
    }
    return {
      messageId,
      reactions: await this.reactions.toggle('DM', messageId, userId, emoji, this.clock.nowIso()),
    };
  }
}
