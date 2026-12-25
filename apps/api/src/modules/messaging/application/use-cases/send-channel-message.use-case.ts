import {
  formatChatMessagePreview,
  MESSAGING_WS_EVENTS,
  type ChannelMessageDto,
  type MessageAttachmentInputDto,
  type PublicUserDto,
  type WsChannelMessageNotifyEvent,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ChannelAccessPort } from '../../../../shared/domain/ports/channel-access.port';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { GifProviderPort } from '../../../gifs/domain/ports/gif-provider.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { StickerReaderPort } from '../../../stickers/domain/ports/sticker-reader.port';
import { ChannelMessage } from '../../domain/entities/channel-message.entity';
import type { ChannelMessageRepository } from '../../domain/repositories/channel-message.repository';
import {
  mapAttachmentToDto,
  resolveMessageAttachment,
} from '../resolve-message-attachment';

export interface SendChannelMessageInput {
  channelId: string;
  content?: string;
  attachment?: MessageAttachmentInputDto | null;
  clientTempId?: string;
}

export interface SendChannelMessageResult {
  message: ChannelMessageDto;
  clientTempId?: string;
}

export class SendChannelMessageUseCase {
  constructor(
    private readonly channelMessages: ChannelMessageRepository,
    private readonly channelAccess: ChannelAccessPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly mediaAssets?: MediaAssetReaderPort,
    private readonly stickerReader?: StickerReaderPort,
    private readonly gifProvider?: GifProviderPort,
  ) {}

  async execute(
    userId: string,
    input: SendChannelMessageInput,
  ): Promise<SendChannelMessageResult> {
    const channel = await this.channelAccess.assertChannelAccess(
      input.channelId,
      userId,
      'TEXT',
    );

    const attachment = await resolveMessageAttachment(
      userId,
      input.attachment,
      {
        mediaAssets: this.mediaAssets,
        stickerReader: this.stickerReader,
        gifProvider: this.gifProvider,
      },
    );

    const message = ChannelMessage.create({
      id: this.idGenerator.generate(),
      channelId: input.channelId,
      authorId: userId,
      content: input.content ?? '',
      attachment,
      nowIso: this.clock.nowIso(),
    });

    await this.channelMessages.save(message);

    const author = await this.userProfiles.findPublicById(userId);
    if (!author) {
      throw new DomainError('NOT_FOUND', 'Autor da mensagem nao encontrado.');
    }

    const dto: ChannelMessageDto = {
      id: message.id,
      channelId: message.channelId,
      author: author as PublicUserDto,
      content: message.content,
      attachment: mapAttachmentToDto(message.attachment, this.mediaAssets),
      createdAt: message.createdAt,
      editedAt: message.editedAt,
      reactions: [],
    };

    const eventPayload = {
      message: dto,
      ...(input.clientTempId ? { clientTempId: input.clientTempId } : {}),
    };

    this.realtime.emitToChannel(
      input.channelId,
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NEW,
      eventPayload,
    );

    const notifyPayload: WsChannelMessageNotifyEvent = {
      groupId: channel.groupId,
      channelId: channel.id,
      channelName: channel.name,
      previewText: formatChatMessagePreview(dto.content, dto.attachment),
      message: dto,
    };

    this.realtime.emitToGroup(
      channel.groupId,
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION,
      notifyPayload,
    );

    return eventPayload;
  }
}
