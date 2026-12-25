import {
  MESSAGING_WS_EVENTS,
  type DirectMessageDto,
  type PublicUserDto,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { DirectMessageRepository } from '../../domain/repositories/direct-message.repository';
import type { MessageReactionRepository } from '../../domain/repositories/message-reaction.repository';
import { mapAttachmentToDto } from '../resolve-message-attachment';

export interface EditDirectMessageInput {
  conversationId: string;
  messageId: string;
  content: string;
  clientTempId?: string;
}

export interface EditDirectMessageResult {
  message: DirectMessageDto;
  clientTempId?: string;
}

export class EditDirectMessageUseCase {
  constructor(
    private readonly directMessages: DirectMessageRepository,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly clock: ClockPort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly mediaAssets?: MediaAssetReaderPort,
    private readonly reactions?: MessageReactionRepository,
  ) {}

  async execute(
    userId: string,
    input: EditDirectMessageInput,
  ): Promise<EditDirectMessageResult> {
    const conversation = await this.directMessages.findConversationById(
      input.conversationId,
    );
    if (!conversation || !conversation.hasParticipant(userId)) {
      throw new DomainError('FORBIDDEN', 'Voce nao participa desta conversa direta.');
    }
    const current = await this.directMessages.findById(input.messageId);
    if (
      !current ||
      current.conversationId !== input.conversationId ||
      current.senderId !== userId
    ) {
      throw new DomainError(
        'FORBIDDEN',
        'A mensagem nao existe ou nao pertence a voce.',
      );
    }

    const edited = current.editContent(input.content, this.clock.nowIso());
    if (!(await this.directMessages.updateEdited(edited))) {
      throw new DomainError('FORBIDDEN', 'Nao foi possivel editar esta mensagem.');
    }

    const sender = await this.userProfiles.findPublicById(userId);
    if (!sender) {
      throw new DomainError('NOT_FOUND', 'Remetente da mensagem nao encontrado.');
    }
    const reactionMap = this.reactions
      ? await this.reactions.listForMessages('DM', [edited.id], userId)
      : new Map();
    const dto: DirectMessageDto = {
      id: edited.id,
      conversationId: edited.conversationId,
      sender: sender as PublicUserDto,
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
    this.realtime.emitToUser(
      conversation.userAId,
      MESSAGING_WS_EVENTS.DM_MESSAGE_UPDATED,
      eventPayload,
    );
    this.realtime.emitToUser(
      conversation.userBId,
      MESSAGING_WS_EVENTS.DM_MESSAGE_UPDATED,
      eventPayload,
    );
    return eventPayload;
  }
}
