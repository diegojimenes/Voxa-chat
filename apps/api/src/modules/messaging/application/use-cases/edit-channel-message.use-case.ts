import {
  MESSAGING_WS_EVENTS,
  type ChannelMessageDto,
  type PublicUserDto,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ChannelAccessPort } from '../../../../shared/domain/ports/channel-access.port';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { ChannelMessageRepository } from '../../domain/repositories/channel-message.repository';
import type { MessageReactionRepository } from '../../domain/repositories/message-reaction.repository';
import { mapAttachmentToDto } from '../resolve-message-attachment';

export interface EditChannelMessageInput {
  channelId: string;
  messageId: string;
  content: string;
  clientTempId?: string;
}

export interface EditChannelMessageResult {
  message: ChannelMessageDto;
  clientTempId?: string;
}

export class EditChannelMessageUseCase {
  constructor(
    private readonly channelMessages: ChannelMessageRepository,
    private readonly channelAccess: ChannelAccessPort,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly clock: ClockPort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly mediaAssets?: MediaAssetReaderPort,
    private readonly reactions?: MessageReactionRepository,
  ) {}

  async execute(
    userId: string,
    input: EditChannelMessageInput,
  ): Promise<EditChannelMessageResult> {
    await this.channelAccess.assertChannelAccess(
      input.channelId,
      userId,
      'TEXT',
    );
    const current = await this.channelMessages.findById(input.messageId);
    if (!current || current.channelId !== input.channelId || current.authorId !== userId) {
      throw new DomainError(
        'FORBIDDEN',
        'A mensagem nao existe ou nao pertence a voce.',
      );
    }

    const edited = current.editContent(input.content, this.clock.nowIso());
    if (!(await this.channelMessages.updateEdited(edited))) {
      throw new DomainError('FORBIDDEN', 'Nao foi possivel editar esta mensagem.');
    }

    const author = await this.userProfiles.findPublicById(userId);
    if (!author) {
      throw new DomainError('NOT_FOUND', 'Autor da mensagem nao encontrado.');
    }
    const reactionMap = this.reactions
      ? await this.reactions.listForMessages('CHANNEL', [edited.id], userId)
      : new Map();
    const dto: ChannelMessageDto = {
      id: edited.id,
      channelId: edited.channelId,
      author: author as PublicUserDto,
      content: edited.content,
      attachment: mapAttachmentToDto(edited.attachment, this.mediaAssets),
      createdAt: edited.createdAt,
      editedAt: edited.editedAt,
      reactions: reactionMap.get(edited.id) ?? [],
    };
    const eventPayload = {
      message: dto,
      ...(input.clientTempId ? { clientTempId: input.clientTempId } : {}),
    };
    this.realtime.emitToChannel(
      input.channelId,
      MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_UPDATED,
      eventPayload,
    );
    return eventPayload;
  }
}
