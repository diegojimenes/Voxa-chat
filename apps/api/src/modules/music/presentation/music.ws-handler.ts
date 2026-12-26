import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import {
  MUSIC_WS_EVENTS,
  musicChannelPayloadSchema,
  musicQueueAddPayloadSchema,
  musicQueueRemovePayloadSchema,
  musicRoomStateDtoSchema,
  musicSeekPayloadSchema,
  musicTrackDtoSchema,
  youTubeVideoIdSchema,
} from '@voxa/contracts';
import { z, type ZodType, type ZodTypeDef } from 'zod';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import {
  WsHandlerRegistry,
  type WsEventContext,
} from '../../../shared/infrastructure/realtime/ws-handler.registry';
import { AddMusicToQueueUseCase } from '../application/use-cases/add-music-to-queue.use-case';
import { GetMusicRoomStateUseCase } from '../application/use-cases/get-music-room-state.use-case';
import { PauseMusicUseCase } from '../application/use-cases/pause-music.use-case';
import { RemoveMusicFromQueueUseCase } from '../application/use-cases/remove-music-from-queue.use-case';
import { ResumeMusicUseCase } from '../application/use-cases/resume-music.use-case';
import { SeekMusicUseCase } from '../application/use-cases/seek-music.use-case';
import { SkipMusicUseCase } from '../application/use-cases/skip-music.use-case';
import { StopMusicUseCase } from '../application/use-cases/stop-music.use-case';

// In client_sync mode, tracks resolved via oEmbed/fallback may carry durationSec = 0.
const wsMusicTrackDtoSchema = musicTrackDtoSchema.extend({
  durationSec: z.number().int().nonnegative(),
});

const wsMusicRoomStateDtoSchema = musicRoomStateDtoSchema.extend({
  currentTrack: wsMusicTrackDtoSchema.nullable(),
  queue: z.array(wsMusicTrackDtoSchema).max(100),
});

const wsMusicActionAckDataSchema = z.object({
  state: wsMusicRoomStateDtoSchema,
});

const wsMusicQueueAddAckDataSchema = z.object({
  state: wsMusicRoomStateDtoSchema,
  addedTrack: wsMusicTrackDtoSchema,
});

const wsMusicQueueRemoveAckDataSchema = z.object({
  state: wsMusicRoomStateDtoSchema,
  removedTrackId: youTubeVideoIdSchema,
});

function parseWsPayload<T>(schema: ZodType<T, ZodTypeDef, unknown>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new DomainError(
      'VALIDATION_ERROR',
      issues[0]?.message ?? 'Payload de música inválido.',
      { issues },
    );
  }
  return result.data;
}

@Injectable()
export class MusicWsHandler implements OnModuleInit {
  constructor(
    @Inject(WsHandlerRegistry)
    private readonly wsRegistry: WsHandlerRegistry,
    @Inject(GetMusicRoomStateUseCase)
    private readonly getState: GetMusicRoomStateUseCase,
    @Inject(AddMusicToQueueUseCase)
    private readonly addToQueue: AddMusicToQueueUseCase,
    @Inject(PauseMusicUseCase)
    private readonly pause: PauseMusicUseCase,
    @Inject(ResumeMusicUseCase)
    private readonly resume: ResumeMusicUseCase,
    @Inject(SeekMusicUseCase)
    private readonly seek: SeekMusicUseCase,
    @Inject(SkipMusicUseCase)
    private readonly skip: SkipMusicUseCase,
    @Inject(RemoveMusicFromQueueUseCase)
    private readonly removeFromQueue: RemoveMusicFromQueueUseCase,
    @Inject(StopMusicUseCase)
    private readonly stop: StopMusicUseCase,
  ) {}

  onModuleInit(): void {
    this.wsRegistry.register({
      name: 'music',
      events: {
        [MUSIC_WS_EVENTS.STATE_GET]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(musicChannelPayloadSchema, ctx.payload);
          const state = await this.getState.execute(payload.channelId, ctx.user.userId);
          return wsMusicActionAckDataSchema.parse({ state });
        },
        [MUSIC_WS_EVENTS.QUEUE_ADD]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(musicQueueAddPayloadSchema, ctx.payload);
          const ack = await this.addToQueue.execute({
            channelId: payload.channelId,
            userId: ctx.user.userId,
            trackId: payload.trackId,
            url: payload.url,
          });
          return wsMusicQueueAddAckDataSchema.parse(ack);
        },
        [MUSIC_WS_EVENTS.PLAYBACK_PAUSE]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(musicChannelPayloadSchema, ctx.payload);
          const ack = await this.pause.execute(payload.channelId, ctx.user.userId);
          return wsMusicActionAckDataSchema.parse(ack);
        },
        [MUSIC_WS_EVENTS.PLAYBACK_RESUME]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(musicChannelPayloadSchema, ctx.payload);
          const ack = await this.resume.execute(payload.channelId, ctx.user.userId);
          return wsMusicActionAckDataSchema.parse(ack);
        },
        [MUSIC_WS_EVENTS.PLAYBACK_SEEK]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(musicSeekPayloadSchema, ctx.payload);
          const ack = await this.seek.execute(
            payload.channelId,
            ctx.user.userId,
            payload.positionMs,
          );
          return wsMusicActionAckDataSchema.parse(ack);
        },
        [MUSIC_WS_EVENTS.PLAYBACK_SKIP]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(musicChannelPayloadSchema, ctx.payload);
          const ack = await this.skip.execute(payload.channelId, ctx.user.userId);
          return wsMusicActionAckDataSchema.parse(ack);
        },
        [MUSIC_WS_EVENTS.QUEUE_REMOVE]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(musicQueueRemovePayloadSchema, ctx.payload);
          const ack = await this.removeFromQueue.execute(
            payload.channelId,
            ctx.user.userId,
            payload.trackId,
          );
          return wsMusicQueueRemoveAckDataSchema.parse(ack);
        },
        [MUSIC_WS_EVENTS.PLAYBACK_STOP]: async (ctx: WsEventContext) => {
          const payload = parseWsPayload(musicChannelPayloadSchema, ctx.payload);
          const ack = await this.stop.execute(payload.channelId, ctx.user.userId);
          return wsMusicActionAckDataSchema.parse(ack);
        },
      },
    });
  }
}