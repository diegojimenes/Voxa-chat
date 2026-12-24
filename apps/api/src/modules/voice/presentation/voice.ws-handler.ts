import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import {
  VOICE_WS_EVENTS,
  voiceHeartbeatPayloadSchema,
  voiceJoinPayloadSchema,
  voiceLeavePayloadSchema,
  voiceScreenStartPayloadSchema,
  voiceScreenStopPayloadSchema,
  voiceSignalAnswerPayloadSchema,
  voiceSignalIceCandidatePayloadSchema,
  voiceSignalOfferPayloadSchema,
  voiceStateUpdatePayloadSchema,
} from '@voxa/contracts';
import type { ZodType, ZodTypeDef } from 'zod';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import {
  WsHandlerRegistry,
  type WsEventContext,
} from '../../../shared/infrastructure/realtime/ws-handler.registry';
import { JoinVoiceRoomUseCase } from '../application/use-cases/join-voice-room.use-case';
import { LeaveVoiceRoomUseCase } from '../application/use-cases/leave-voice-room.use-case';
import { ProcessVoiceHeartbeatUseCase } from '../application/use-cases/process-voice-heartbeat.use-case';
import { RelayWebRtcSignalUseCase } from '../application/use-cases/relay-webrtc-signal.use-case';
import { StartScreenShareUseCase } from '../application/use-cases/start-screen-share.use-case';
import { StopScreenShareUseCase } from '../application/use-cases/stop-screen-share.use-case';
import { UpdateVoiceStateUseCase } from '../application/use-cases/update-voice-state.use-case';

function parseWsPayload<T>(schema: ZodType<T, ZodTypeDef, unknown>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new DomainError(
      'VALIDATION_ERROR',
      issues[0]?.message ?? 'Payload de voz invalido.',
      { issues },
    );
  }
  return result.data;
}

@Injectable()
export class VoiceWsHandler implements OnModuleInit {
  constructor(
    @Inject(WsHandlerRegistry)
    private readonly wsRegistry: WsHandlerRegistry,
    @Inject(JoinVoiceRoomUseCase)
    private readonly joinVoiceRoom: JoinVoiceRoomUseCase,
    @Inject(LeaveVoiceRoomUseCase)
    private readonly leaveVoiceRoom: LeaveVoiceRoomUseCase,
    @Inject(ProcessVoiceHeartbeatUseCase)
    private readonly processHeartbeat: ProcessVoiceHeartbeatUseCase,
    @Inject(UpdateVoiceStateUseCase)
    private readonly updateVoiceState: UpdateVoiceStateUseCase,
    @Inject(RelayWebRtcSignalUseCase)
    private readonly relaySignal: RelayWebRtcSignalUseCase,
    @Inject(StartScreenShareUseCase)
    private readonly startScreenShare: StartScreenShareUseCase,
    @Inject(StopScreenShareUseCase)
    private readonly stopScreenShare: StopScreenShareUseCase,
  ) {}

  onModuleInit(): void {
    this.wsRegistry.register({
      name: 'voice',
      onDisconnect: async ({ socketId }) => {
        await this.leaveVoiceRoom.executeOnDisconnect(socketId);
      },
      events: {
        [VOICE_WS_EVENTS.JOIN]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(voiceJoinPayloadSchema, ctx.payload);
          return this.joinVoiceRoom.execute({
            channelId: payload.channelId,
            userId: ctx.user.userId,
            socketId: ctx.socketId,
            muted: payload.muted,
            deafened: payload.deafened,
          });
        },
        [VOICE_WS_EVENTS.LEAVE]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(voiceLeavePayloadSchema, ctx.payload);
          return this.leaveVoiceRoom.execute({
            channelId: payload.channelId,
            userId: ctx.user.userId,
            socketId: ctx.socketId,
          });
        },
        [VOICE_WS_EVENTS.HEARTBEAT]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(voiceHeartbeatPayloadSchema, ctx.payload);
          return this.processHeartbeat.execute({
            channelId: payload.channelId,
            userId: ctx.user.userId,
            socketId: ctx.socketId,
          });
        },
        [VOICE_WS_EVENTS.STATE_UPDATE]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(voiceStateUpdatePayloadSchema, ctx.payload);
          return this.updateVoiceState.execute({
            channelId: payload.channelId,
            userId: ctx.user.userId,
            muted: payload.muted,
            deafened: payload.deafened,
            speaking: payload.speaking,
          });
        },
        [VOICE_WS_EVENTS.SIGNAL_OFFER]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(voiceSignalOfferPayloadSchema, ctx.payload);
          return this.relaySignal.relayOffer({
            channelId: payload.channelId,
            fromUserId: ctx.user.userId,
            targetUserId: payload.targetUserId,
            sdp: payload.sdp,
            reason: payload.reason,
          });
        },
        [VOICE_WS_EVENTS.SIGNAL_ANSWER]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(voiceSignalAnswerPayloadSchema, ctx.payload);
          return this.relaySignal.relayAnswer({
            channelId: payload.channelId,
            fromUserId: ctx.user.userId,
            targetUserId: payload.targetUserId,
            sdp: payload.sdp,
          });
        },
        [VOICE_WS_EVENTS.SIGNAL_ICE_CANDIDATE]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(
            voiceSignalIceCandidatePayloadSchema,
            ctx.payload,
          );
          return this.relaySignal.relayIceCandidate({
            channelId: payload.channelId,
            fromUserId: ctx.user.userId,
            targetUserId: payload.targetUserId,
            candidate: payload.candidate,
          });
        },
        [VOICE_WS_EVENTS.SCREEN_START]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(voiceScreenStartPayloadSchema, ctx.payload);
          return this.startScreenShare.execute({
            channelId: payload.channelId,
            userId: ctx.user.userId,
          });
        },
        [VOICE_WS_EVENTS.SCREEN_STOP]: (ctx: WsEventContext) => {
          const payload = parseWsPayload(voiceScreenStopPayloadSchema, ctx.payload);
          return this.stopScreenShare.execute({
            channelId: payload.channelId,
            userId: ctx.user.userId,
          });
        },
      },
    });
  }
}
