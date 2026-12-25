import {
  MESSAGING_WS_EVENTS,
  type DirectMessageDto,
  type MessageAttachmentInputDto,
  type PublicUserDto,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { UnitOfWorkPort } from '../../../../shared/domain/ports/unit-of-work.port';
import type { UserProfileReaderPort } from '../../../auth/domain/ports/user-profile-reader.port';
import type { UserConnection } from '../../../connections/domain/entities/user-connection.entity';
import type { DmConnectionGatePort } from '../../../connections/domain/ports/dm-connection-gate.port';
import type { GifProviderPort } from '../../../gifs/domain/ports/gif-provider.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { StickerReaderPort } from '../../../stickers/domain/ports/sticker-reader.port';
import { DirectMessage } from '../../domain/entities/direct-message.entity';
import type { DirectMessageRepository } from '../../domain/repositories/direct-message.repository';
import {
  mapAttachmentToDto,
  resolveMessageAttachment,
} from '../resolve-message-attachment';

export interface SendDirectMessageInput {
  conversationId: string;
  content?: string;
  attachment?: MessageAttachmentInputDto | null;
  clientTempId?: string;
}

export interface SendDirectMessageResult {
  message: DirectMessageDto;
  clientTempId?: string;
}

export class SendDirectMessageUseCase {
  constructor(
    private readonly directMessages: DirectMessageRepository,
    private readonly userProfiles: UserProfileReaderPort,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly realtime: RealtimeEmitterPort,
    private readonly mediaAssets?: MediaAssetReaderPort,
    private readonly stickerReader?: StickerReaderPort,
    private readonly gifProvider?: GifProviderPort,
    private readonly dmGate?: DmConnectionGatePort,
  ) {}

  async execute(
    userId: string,
    input: SendDirectMessageInput,
  ): Promise<SendDirectMessageResult> {
    const conversation = await this.directMessages.findConversationById(
      input.conversationId,
    );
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

    const attachment = await resolveMessageAttachment(
      userId,
      input.attachment,
      {
        mediaAssets: this.mediaAssets,
        stickerReader: this.stickerReader,
        gifProvider: this.gifProvider,
      },
    );

    const nowIso = this.clock.nowIso();
    const message = DirectMessage.create({
      id: this.idGenerator.generate(),
      conversationId: conversation.id,
      senderId: userId,
      content: input.content ?? '',
      attachment,
      nowIso,
    });

    const peerId = conversation.getPeerId(userId);
    let createdDmRequest: UserConnection | null = null;

    await this.unitOfWork.runInTransaction(() => {
      if (this.dmGate) {
        const connection = this.dmGate.findConnectionSync(userId, peerId);
        const sentCount = this.directMessages.countMessagesBySenderSync(
          conversation.id,
          userId,
        );

        if (!connection) {
          if (sentCount > 0) {
            throw new DomainError(
              'DM_REQUEST_PENDING_ACCEPTANCE',
              'Aguarde a pessoa aceitar seu pedido para continuar a conversa.',
            );
          }
          this.directMessages.saveMessageAndTouchConversationSync(message, nowIso);
          createdDmRequest = this.dmGate.createDmRequestPendingSync({
            id: this.idGenerator.generate(),
            senderId: userId,
            recipientId: peerId,
            nowIso,
          });
          return;
        }

        if (connection.status === 'DECLINED') {
          throw new DomainError(
            'DM_REQUEST_DECLINED',
            'Esta solicitação de mensagem foi recusada.',
          );
        }

        if (connection.status === 'PENDING') {
          const canSendFirstOnConnectionRequest =
            connection.source === 'CONNECTION' &&
            connection.requesterId === userId &&
            sentCount === 0;
          if (!canSendFirstOnConnectionRequest) {
            throw new DomainError(
              'DM_REQUEST_PENDING_ACCEPTANCE',
              connection.requesterId === userId
                ? 'Pedido enviado. Aguardando a pessoa aceitar para continuar a conversa.'
                : 'Aceite a solicitação de conexão antes de responder.',
            );
          }
        }
      }

      this.directMessages.saveMessageAndTouchConversationSync(message, nowIso);
    });

    const sender = await this.userProfiles.findPublicById(userId);
    if (!sender) {
      throw new DomainError('NOT_FOUND', 'Remetente nao encontrado.');
    }

    const dto: DirectMessageDto = {
      id: message.id,
      conversationId: message.conversationId,
      sender: sender as PublicUserDto,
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

    this.realtime.emitToUser(
      conversation.userAId,
      MESSAGING_WS_EVENTS.DM_MESSAGE_NEW,
      eventPayload,
    );
    this.realtime.emitToUser(
      conversation.userBId,
      MESSAGING_WS_EVENTS.DM_MESSAGE_NEW,
      eventPayload,
    );

    if (createdDmRequest && this.dmGate) {
      this.dmGate.emitConnectionUpdated(createdDmRequest);
    }

    return eventPayload;
  }
}
