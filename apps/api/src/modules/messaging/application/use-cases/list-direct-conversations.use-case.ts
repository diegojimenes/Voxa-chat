import {
  formatChatMessagePreview,
  type DirectConversationDto,
  type DirectConversationListResponseDto,
} from '@voxa/contracts';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { DirectMessageRepository } from '../../domain/repositories/direct-message.repository';

export class ListDirectConversationsUseCase {
  constructor(
    private readonly directMessages: DirectMessageRepository,
    private readonly userProfiles: UserProfileReaderPort,
  ) {}

  async execute(userId: string): Promise<DirectConversationListResponseDto> {
    const entries = await this.directMessages.listConversationsForUser(userId);
    const peerIds = entries.map((e) => e.conversation.getPeerId(userId));
    const profiles = await this.userProfiles.findPublicByIds(peerIds);

    const items: DirectConversationDto[] = entries.map((entry) => {
      const peerId = entry.conversation.getPeerId(userId);
      const peer = profiles.get(peerId) ?? {
        id: peerId,
        username: 'usuario',
        displayName: 'Usuario',
        avatarUrl: null,
        online: false,
      };
      return {
        id: entry.conversation.id,
        peer,
        lastMessage: entry.lastMessage
          ? {
              id: entry.lastMessage.id,
              senderId: entry.lastMessage.senderId,
              content: entry.lastMessage.content,
              attachmentType: entry.lastMessage.attachment?.type ?? null,
              previewText: formatChatMessagePreview(
                entry.lastMessage.content,
                entry.lastMessage.attachment,
              ),
              createdAt: entry.lastMessage.createdAt,
            }
          : null,
        lastMessageAt: entry.conversation.lastMessageAt,
        createdAt: entry.conversation.createdAt,
      };
    });

    return { items };
  }
}
