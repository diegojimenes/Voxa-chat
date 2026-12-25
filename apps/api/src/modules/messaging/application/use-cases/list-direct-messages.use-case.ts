import type { CursorPage, DirectMessageDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { DirectMessageRepository } from '../../domain/repositories/direct-message.repository';
import type { MessageReactionRepository } from '../../domain/repositories/message-reaction.repository';
import { decodeMessageCursor, encodeMessageCursor } from '../cursor.util';
import { mapAttachmentToDto } from '../resolve-message-attachment';

export class ListDirectMessagesUseCase {
  constructor(
    private readonly directMessages: DirectMessageRepository,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly mediaAssets?: MediaAssetReaderPort,
    private readonly reactions?: MessageReactionRepository,
  ) {}

  async execute(
    userId: string,
    conversationId: string,
    rawCursor?: string,
    limit = 30,
  ): Promise<CursorPage<DirectMessageDto>> {
    const conversation =
      await this.directMessages.findConversationById(conversationId);
    if (!conversation) {
      throw new DomainError(
        'CONVERSATION_NOT_FOUND',
        'Conversa direta nao encontrada.',
      );
    }

    if (!conversation.hasParticipant(userId)) {
      throw new DomainError(
        'FORBIDDEN',
        'Voce nao participa desta conversa direta.',
      );
    }

    const cursor = decodeMessageCursor(rawCursor);
    const page = await this.directMessages.listMessages(
      conversationId,
      cursor,
      limit,
    );

    const profiles = await this.userProfiles.findPublicByIds(
      page.items.map((m) => m.senderId),
    );
    const reactions = this.reactions
      ? await this.reactions.listForMessages('DM', page.items.map((m) => m.id), userId)
      : new Map();

    const items: DirectMessageDto[] = page.items.map((m) => {
      const sender = profiles.get(m.senderId) ?? {
        id: m.senderId,
        username: 'usuario',
        displayName: 'Usuario',
        avatarUrl: null,
        online: false,
      };
      return {
        id: m.id,
        conversationId: m.conversationId,
        sender,
        content: m.content,
        attachment: mapAttachmentToDto(m.attachment, this.mediaAssets),
        createdAt: m.createdAt,
        editedAt: m.editedAt,
        reactions: reactions.get(m.id) ?? [],
      };
    });

    const lastItem = page.items[page.items.length - 1];
    const nextCursor =
      page.hasMore && lastItem
        ? encodeMessageCursor({
            createdAt: lastItem.createdAt,
            id: lastItem.id,
          })
        : null;

    return { items, nextCursor };
  }
}
