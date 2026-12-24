import { DomainError } from '../../../../shared/domain/errors/domain.error';
import { DIRECT_MESSAGE_REPOSITORY, type DirectMessageRepository } from '../../domain/repositories/direct-message.repository';

export class DeleteDirectMessageUseCase {
  constructor(private readonly messages: DirectMessageRepository) {}

  async execute(userId: string, conversationId: string, messageId: string): Promise<void> {
    const conversation = await this.messages.findConversationById(conversationId);
    if (!conversation || !conversation.hasParticipant(userId)) {
      throw new DomainError('FORBIDDEN', 'Você não pode acessar esta conversa.');
    }
    if (!(await this.messages.deleteById(messageId, userId))) {
      throw new DomainError('FORBIDDEN', 'A mensagem não existe ou não pertence a você.');
    }
  }
}
