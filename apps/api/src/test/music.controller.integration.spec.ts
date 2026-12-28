import 'reflect-metadata';
import type { AddressInfo } from 'node:net';
import { Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MUSIC_WS_EVENTS } from '@voxa/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configureApp } from '../bootstrap';
import { TOKEN_SERVICE_PORT, type TokenServicePort } from '../modules/auth/domain/ports/token-service.port';
import { AddMusicToQueueUseCase } from '../modules/music/application/use-cases/add-music-to-queue.use-case';
import { CleanupEmptyRoomMusicUseCase } from '../modules/music/application/use-cases/cleanup-empty-room-music.use-case';
import { GetMusicRoomStateUseCase } from '../modules/music/application/use-cases/get-music-room-state.use-case';
import { HandleTrackEndedUseCase } from '../modules/music/application/use-cases/handle-track-ended.use-case';
import { PauseMusicUseCase } from '../modules/music/application/use-cases/pause-music.use-case';
import { RemoveMusicFromQueueUseCase } from '../modules/music/application/use-cases/remove-music-from-queue.use-case';
import { ResumeMusicUseCase } from '../modules/music/application/use-cases/resume-music.use-case';
import { SearchMusicUseCase } from '../modules/music/application/use-cases/search-music.use-case';
import { SeekMusicUseCase } from '../modules/music/application/use-cases/seek-music.use-case';
import { SkipMusicUseCase } from '../modules/music/application/use-cases/skip-music.use-case';
import { StopMusicUseCase } from '../modules/music/application/use-cases/stop-music.use-case';
import { StreamMusicAudioUseCase } from '../modules/music/application/use-cases/stream-music-audio.use-case';
import type { MusicRoomOrchestrator } from '../modules/music/application/services/music-room.orchestrator';
import { STREAM_TOKEN_PORT } from '../modules/music/domain/ports/stream-token.port';
import { MusicController } from '../modules/music/presentation/music.controller';
import { MusicWsHandler } from '../modules/music/presentation/music.ws-handler';
import { WsHandlerRegistry, type WsEventContext } from '../shared/infrastructure/realtime/ws-handler.registry';
import { CHANNEL_ID, TRACK_A, USER_ID, createMusicHarness } from './music-harness';

const harness = createMusicHarness({ playbackMode: 'server_stream' });

const useCaseProviders = [
  AddMusicToQueueUseCase,
  CleanupEmptyRoomMusicUseCase,
  GetMusicRoomStateUseCase,
  HandleTrackEndedUseCase,
  PauseMusicUseCase,
  RemoveMusicFromQueueUseCase,
  ResumeMusicUseCase,
  SearchMusicUseCase,
  SeekMusicUseCase,
  SkipMusicUseCase,
  StopMusicUseCase,
  StreamMusicAudioUseCase,
].map((UseCase) => ({
  provide: UseCase,
  useFactory: (orchestrator: MusicRoomOrchestrator) => new (UseCase as new (o: MusicRoomOrchestrator) => unknown)(orchestrator),
}));

@Module({
  controllers: [MusicController],
  providers: [
    { provide: 'HARNESS_ORCHESTRATOR', useValue: harness.orchestrator },
    ...useCaseProviders.map((p) => ({ ...p, inject: ['HARNESS_ORCHESTRATOR'] })),
    { provide: STREAM_TOKEN_PORT, useValue: harness.tokens },
    {
      provide: TOKEN_SERVICE_PORT,
      useValue: {
        sign: async () => 'test-token',
        verify: async (token: string) =>
          token === 'test-token' ? { sub: USER_ID, username: 'maria' } : null,
      } satisfies TokenServicePort,
    },
    WsHandlerRegistry,
    MusicWsHandler,
  ],
})
class MusicTestModule {}

describe('Music REST + WS presentation (no external YouTube calls)', () => {
  let app: INestApplication;
  let origin: string;
  let baseUrl: string;
  const auth = { Authorization: 'Bearer test-token' };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [MusicTestModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, harness.env);
    await app.listen(0);
    const address = app.getHttpServer().address() as AddressInfo;
    origin = `http://127.0.0.1:${address.port}`;
    baseUrl = `${origin}/api/v1`;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /music/search returns validated candidates and rejects forbidden members', async () => {
    harness.provider.searchResults = [
      {
        trackId: TRACK_A,
        title: 'Song',
        channelName: 'Artist',
        durationSec: 180,
        thumbnailUrl: `https://i.ytimg.com/vi/${TRACK_A}/mqdefault.jpg`,
      },
    ];
    const ok = await fetch(`${baseUrl}/music/search?channelId=${CHANNEL_ID}&q=song`, {
      headers: auth,
    });
    expect(ok.status).toBe(200);
    expect((await ok.json() as { results: Array<{ id: string }> }).results[0]?.id).toBe(TRACK_A);

    harness.presence.remove(CHANNEL_ID, USER_ID);
    const forbidden = await fetch(`${baseUrl}/music/search?channelId=${CHANNEL_ID}&q=song`, {
      headers: auth,
    });
    expect(forbidden.status).toBe(403);
    expect((await forbidden.json() as { error: { code: string } }).error.code).toBe('FORBIDDEN');
    harness.presence.add(CHANNEL_ID, USER_ID);
  });

  it('GET /music/channels/:channelId/state returns 403 for non-members and 200 for members', async () => {
    harness.presence.remove(CHANNEL_ID, USER_ID);
    const forbidden = await fetch(`${baseUrl}/music/channels/${CHANNEL_ID}/state`, { headers: auth });
    expect(forbidden.status).toBe(403);

    harness.presence.add(CHANNEL_ID, USER_ID);
    const ok = await fetch(`${baseUrl}/music/channels/${CHANNEL_ID}/state`, { headers: auth });
    expect(ok.status).toBe(200);
    expect((await ok.json() as { status: string }).status).toBe('idle');
  });

  it('streams 200/206/416 with hardened headers and rejects invalid tokens with 401', async () => {
    const ack = await harness.orchestrator.addToQueue({
      channelId: CHANNEL_ID,
      userId: USER_ID,
      trackId: TRACK_A,
    });
    await harness.flushPrepare();
    const state = ack.state.status === 'playing' ? ack.state : await harness.orchestrator.getState(CHANNEL_ID, USER_ID);
    const streamUrl = state.streamUrl as string;
    expect(streamUrl).toBeTruthy();
    const pathAndQuery = new URL(streamUrl, origin).pathname + new URL(streamUrl, origin).search;

    const invalid = await fetch(`${origin}${pathAndQuery.replace(/token=[^&]+/, 'token=tampered')}`);
    expect(invalid.status).toBe(401);
    expect((await invalid.json() as { error: { code: string } }).error.code).toBe('MUSIC_STREAM_TOKEN_INVALID');

    const full = await fetch(`${origin}${pathAndQuery}`);
    expect(full.status).toBe(200);
    expect(full.headers.get('content-type')).toBe('audio/mp4');
    expect(full.headers.get('content-length')).toBe('1024');
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    expect(full.headers.get('cache-control')).toBe('private, no-store');
    expect(full.headers.get('x-content-type-options')).toBe('nosniff');
    expect(full.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(full.headers.get('referrer-policy')).toBe('no-referrer');
    expect(full.headers.get('content-disposition')).toBe(`inline; filename="voxa-music-${TRACK_A}.m4a"`);
    expect((await full.arrayBuffer()).byteLength).toBe(1024);

    const partial = await fetch(`${origin}${pathAndQuery}`, {
      headers: { Range: 'bytes=100-199' },
    });
    expect(partial.status).toBe(206);
    expect(partial.headers.get('content-range')).toBe('bytes 100-199/1024');
    expect(partial.headers.get('content-length')).toBe('100');
    expect((await partial.arrayBuffer()).byteLength).toBe(100);

    const unsatisfiable = await fetch(`${origin}${pathAndQuery}`, {
      headers: { Range: 'bytes=2000-' },
    });
    expect(unsatisfiable.status).toBe(416);
    expect(unsatisfiable.headers.get('content-range')).toBe('bytes */1024');
    expect((await unsatisfiable.json() as { error: { code: string } }).error.code).toBe(
      'MUSIC_RANGE_NOT_SATISFIABLE',
    );
  });

  it('registers all 8 WS events and validates payloads via Zod', async () => {
    const registry = app.get(WsHandlerRegistry);
    const entries = new Map(registry.getEventEntries());
    expect(entries.size).toBe(8);
    expect(entries.has(MUSIC_WS_EVENTS.STATE_GET)).toBe(true);
    expect(entries.has(MUSIC_WS_EVENTS.PLAYBACK_STOP)).toBe(true);

    const ctx = {
      payload: { channelId: 'not-a-uuid' },
      user: { userId: USER_ID, username: 'maria' },
      socketId: 's',
    } as WsEventContext;
    await expect(entries.get(MUSIC_WS_EVENTS.STATE_GET)?.(ctx)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
  });

  it('client_sync WS ACK allows durationSec=0 fallback tracks without Zod errors', async () => {
    const syncHarness = createMusicHarness({ playbackMode: 'client_sync' });
    syncHarness.provider.inspectError = new Error('yt-dlp bot check');
    const registry = new WsHandlerRegistry();
    const wsHandler = new MusicWsHandler(
      registry,
      new GetMusicRoomStateUseCase(syncHarness.orchestrator),
      new AddMusicToQueueUseCase(syncHarness.orchestrator),
      new PauseMusicUseCase(syncHarness.orchestrator),
      new ResumeMusicUseCase(syncHarness.orchestrator),
      new SeekMusicUseCase(syncHarness.orchestrator),
      new SkipMusicUseCase(syncHarness.orchestrator),
      new RemoveMusicFromQueueUseCase(syncHarness.orchestrator),
      new StopMusicUseCase(syncHarness.orchestrator),
    );
    wsHandler.onModuleInit();

    const entries = new Map(registry.getEventEntries());
    const ack = (await entries.get(MUSIC_WS_EVENTS.QUEUE_ADD)?.({
      payload: { channelId: CHANNEL_ID, trackId: TRACK_A },
      user: { userId: USER_ID, username: 'maria' },
      socketId: 's-sync',
    } as WsEventContext)) as {
      addedTrack: { title: string; durationSec: number };
      state: { status: string; streamUrl: string | null };
    };

    expect(ack.addedTrack.title).toBe(`YouTube Video (${TRACK_A})`);
    expect(ack.addedTrack.durationSec).toBe(0);
    expect(ack.state.status).toBe('playing');
    expect(ack.state.streamUrl).toBeNull();
  });
});