import type { CursorPage, DirectMessageDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { DirectMessageRepository } from '../../domain/repositories/direct-message.repository';
import { decodeMessageCursor, encodeMessageCursor } from '../cursor.util';
import { mapAttachmentToDto } from '../resolve-message-attachment';

export class ListDirectMessagesUseCase {
  constructor(
    private readonly directMessages: DirectMessageRepository,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly mediaAssets?: MediaAssetReaderPort,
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
