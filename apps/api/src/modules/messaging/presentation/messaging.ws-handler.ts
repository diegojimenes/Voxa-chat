import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  MESSAGING_WS_EVENTS,
  channelSubscribePayloadSchema,
  channelUnsubscribePayloadSchema,
  wsEditChannelMessagePayloadSchema,
  wsEditDirectMessagePayloadSchema,
  wsSendChannelMessagePayloadSchema,
  wsSendDirectMessagePayloadSchema,
} from '@voxa/contracts';
import type { ZodType, ZodTypeDef } from 'zod';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import {
  CHANNEL_ACCESS_PORT,
  type ChannelAccessPort,
} from '../../../shared/domain/ports/channel-access.port';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../../shared/domain/ports/realtime-emitter.port';
import {
  WsHandlerRegistry,
  type WsEventContext,
} from '../../../shared/infrastructure/realtime/ws-handler.registry';
import { SendChannelMessageUseCase } from '../application/use-cases/send-channel-message.use-case';
import { SendDirectMessageUseCase } from '../application/use-cases/send-direct-message.use-case';
import { EditChannelMessageUseCase } from '../application/use-cases/edit-channel-message.use-case';
import { EditDirectMessageUseCase } from '../application/use-cases/edit-direct-message.use-case';

function parseWsPayload<T>(
  schema: ZodType<T, ZodTypeDef, unknown>,
  raw: unknown,
): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0]?.message ?? 'Payload WebSocket invalido.';
    throw new DomainError('VALIDATION_ERROR', first);
  }
  return result.data;
}

@Injectable()
export class MessagingWsHandler implements OnModuleInit {
  constructor(
    @Inject(WsHandlerRegistry)
    private readonly wsRegistry: WsHandlerRegistry,
    @Inject(CHANNEL_ACCESS_PORT)
    private readonly channelAccess: ChannelAccessPort,
    @Inject(REALTIME_EMITTER_PORT)
    private readonly realtime: RealtimeEmitterPort,
    @Inject(SendChannelMessageUseCase)
    private readonly sendChannelMessage: SendChannelMessageUseCase,
    @Inject(SendDirectMessageUseCase)
    private readonly sendDirectMessage: SendDirectMessageUseCase,
    @Inject(EditChannelMessageUseCase)
    private readonly editChannelMessage: EditChannelMessageUseCase,
    @Inject(EditDirectMessageUseCase)
    private readonly editDirectMessage: EditDirectMessageUseCase,
  ) {}

  onModuleInit(): void {
    this.wsRegistry.register({
      name: 'messaging',
      events: {
        [MESSAGING_WS_EVENTS.CHANNEL_SUBSCRIBE]: async (ctx: WsEventContext) => {
          const { channelId } = parseWsPayload(
            channelSubscribePayloadSchema,
            ctx.payload,
          );
          await this.channelAccess.assertChannelAccess(
            channelId,
            ctx.user.userId,
            'TEXT',
          );
          this.realtime.joinSocketToRoom(ctx.socketId, `channel:${channelId}`);
          return { channelId };
        },
        [MESSAGING_WS_EVENTS.CHANNEL_UNSUBSCRIBE]: (ctx: WsEventContext) => {
          const { channelId } = parseWsPayload(
            channelUnsubscribePayloadSchema,
            ctx.payload,
          );
          this.realtime.leaveSocketFromRoom(
            ctx.socketId,
            `channel:${channelId}`,
          );
          return { channelId };
        },
        [MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_SEND]: async (
          ctx: WsEventContext,
        ) => {
          const parsed = parseWsPayload(
            wsSendChannelMessagePayloadSchema,
            ctx.payload,
          );
          return this.sendChannelMessage.execute(ctx.user.userId, parsed);
        },
        [MESSAGING_WS_EVENTS.DM_MESSAGE_SEND]: async (ctx: WsEventContext) => {
          const parsed = parseWsPayload(
            wsSendDirectMessagePayloadSchema,
            ctx.payload,
          );
          return this.sendDirectMessage.execute(ctx.user.userId, parsed);
        },
        [MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_EDIT]: async (
          ctx: WsEventContext,
        ) => {
          const parsed = parseWsPayload(
            wsEditChannelMessagePayloadSchema,
            ctx.payload,
          );
          return this.editChannelMessage.execute(ctx.user.userId, parsed);
        },
        [MESSAGING_WS_EVENTS.DM_MESSAGE_EDIT]: async (ctx: WsEventContext) => {
          const parsed = parseWsPayload(
            wsEditDirectMessagePayloadSchema,
            ctx.payload,
          );
          return this.editDirectMessage.execute(ctx.user.userId, parsed);
        },
      },
    });
  }
}
