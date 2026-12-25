import type { ChannelMessageDto, CursorPage } from '@voxa/contracts';
import type { ChannelAccessPort } from '../../../../shared/domain/ports/channel-access.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { ChannelMessageRepository } from '../../domain/repositories/channel-message.repository';
import type { MessageReactionRepository } from '../../domain/repositories/message-reaction.repository';
import { decodeMessageCursor, encodeMessageCursor } from '../cursor.util';
import { mapAttachmentToDto } from '../resolve-message-attachment';

export class ListChannelMessagesUseCase {
  constructor(
    private readonly channelMessages: ChannelMessageRepository,
    private readonly channelAccess: ChannelAccessPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly mediaAssets?: MediaAssetReaderPort,
    private readonly reactions?: MessageReactionRepository,
  ) {}

  async execute(
    userId: string,
    channelId: string,
    rawCursor?: string,
    limit = 30,
  ): Promise<CursorPage<ChannelMessageDto>> {
    await this.channelAccess.assertChannelAccess(channelId, userId, 'TEXT');

    const cursor = decodeMessageCursor(rawCursor);
    const page = await this.channelMessages.listByChannel(
      channelId,
      cursor,
      limit,
    );

    const authorIds = page.items.map((m) => m.authorId);
    const profiles = await this.userProfiles.findPublicByIds(authorIds);
    const reactions = this.reactions
      ? await this.reactions.listForMessages('CHANNEL', page.items.map((m) => m.id), userId)
      : new Map();

    const items: ChannelMessageDto[] = page.items.map((m) => {
      const author = profiles.get(m.authorId) ?? {
        id: m.authorId,
        username: 'usuario',
        displayName: 'Usuario',
        avatarUrl: null,
        online: false,
      };
      return {
        id: m.id,
        channelId: m.channelId,
        author,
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
