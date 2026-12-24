import {
  formatChatMessagePreview,
  type DirectConversationResponseDto,
  type OpenDirectConversationRequestDto,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import { DirectConversation } from '../../domain/entities/direct-conversation.entity';
import type { DirectMessageRepository } from '../../domain/repositories/direct-message.repository';

export class OpenDirectConversationUseCase {
  constructor(
    private readonly directMessages: DirectMessageRepository,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    userId: string,
    input: OpenDirectConversationRequestDto,
  ): Promise<DirectConversationResponseDto> {
    if (userId === input.targetUserId) {
      throw new DomainError(
        'DM_SELF_NOT_ALLOWED',
        'Nao e possivel iniciar uma conversa direta consigo mesmo.',
      );
    }

    const peer = await this.userProfiles.findPublicById(input.targetUserId);
    if (!peer) {
      throw new DomainError('NOT_FOUND', 'Usuario de destino nao encontrado.');
    }

    const candidate = DirectConversation.create({
      id: this.idGenerator.generate(),
      initiatorUserId: userId,
      targetUserId: input.targetUserId,
      nowIso: this.clock.nowIso(),
    });

    const result = await this.unitOfWork.runInTransaction(() =>
      this.directMessages.findOrCreateConversationSync(candidate),
    );

    return {
      conversation: {
        id: result.conversation.id,
        peer,
        lastMessage: result.lastMessage
          ? {
              id: result.lastMessage.id,
              senderId: result.lastMessage.senderId,
              content: result.lastMessage.content,
              attachmentType: result.lastMessage.attachment?.type ?? null,
              previewText: formatChatMessagePreview(
                result.lastMessage.content,
                result.lastMessage.attachment,
              ),
              createdAt: result.lastMessage.createdAt,
            }
          : null,
        lastMessageAt: result.conversation.lastMessageAt,
        createdAt: result.conversation.createdAt,
      },
    };
  }
}
