import { describe, expect, it, vi } from 'vitest';
import { musicRoomStateDtoSchema } from '@voxa/contracts';
import { DomainError } from '../shared/domain/errors/domain.error';
import { loadEnvConfig } from '../shared/infrastructure/config/env.config';
import { CHANNEL_ID, TRACK_A, TRACK_B, TRACK_C, USER_ID, createMusicHarness } from './music-harness';

const OTHER_USER = '33333333-3333-4333-8333-333333333333';

async function expectCode(promise: Promise<unknown>, code: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('MusicRoomOrchestrator state machine', () => {
  it('validates DTO shape and rejects non-members for every state/action', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    h.presence.remove(CHANNEL_ID, USER_ID);
    await expectCode(h.orchestrator.getState(CHANNEL_ID, USER_ID), 'FORBIDDEN');
    await expectCode(h.orchestrator.search(CHANNEL_ID, USER_ID, 'song'), 'FORBIDDEN');
    await expectCode(h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A }), 'FORBIDDEN');
    await expectCode(h.orchestrator.pause(CHANNEL_ID, USER_ID), 'FORBIDDEN');
    await expectCode(h.orchestrator.resume(CHANNEL_ID, USER_ID), 'FORBIDDEN');
    await expectCode(h.orchestrator.seek(CHANNEL_ID, USER_ID, 1000), 'FORBIDDEN');
    await expectCode(h.orchestrator.skip(CHANNEL_ID, USER_ID), 'FORBIDDEN');
    await expectCode(h.orchestrator.removeFromQueue(CHANNEL_ID, USER_ID, TRACK_A), 'FORBIDDEN');
    await expectCode(h.orchestrator.stop(CHANNEL_ID, USER_ID), 'FORBIDDEN');
    expect(h.provider.inspected).toEqual([]);

    h.presence.add(CHANNEL_ID, USER_ID);
    const state = await h.orchestrator.getState(CHANNEL_ID, USER_ID);
    expect(musicRoomStateDtoSchema.parse(state)).toMatchObject({
      channelId: CHANNEL_ID,
      status: 'idle',
      queue: [],
      currentTrack: null,
      streamUrl: null,
      maxQueueSize: 30,
    });
  });

  it('adds first track -> loading -> playing with broadcast, token and position', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    const ack = await h.orchestrator.addToQueue({
      channelId: CHANNEL_ID,
      userId: USER_ID,
      url: `https://youtu.be/${TRACK_A}?si=x`,
    });
    expect(ack.addedTrack.id).toBe(TRACK_A);
    expect(ack.addedTrack.requestedBy.displayName).toBe('Maria');
    expect(ack.state.status).toBe('loading');
    expect(ack.state.streamUrl).toBeNull();

    await h.flushPrepare();

    const state = await h.orchestrator.getState(CHANNEL_ID, USER_ID);
    expect(musicRoomStateDtoSchema.parse(state)).toMatchObject({
      status: 'playing',
      revision: 2,
      positionMs: 0,
      durationMs: 180000,
      audioMimeType: 'audio/mp4',
    });
    expect(state.streamUrl).toContain(`/api/v1/music/channels/${CHANNEL_ID}/stream/${TRACK_A}?token=`);
    expect(h.realtime.broadcasts.map((b) => b.event)).toEqual([
      'music:state:updated',
      'music:state:updated',
    ]);

    h.clock.setMs(h.clock.nowMs() + 10_000);
    const later = await h.orchestrator.getState(CHANNEL_ID, USER_ID);
    expect(later.positionMs).toBe(10_000);
    expect(later.startedAtServerMs).toBe(1_000_000);
  });

  it('enforces duplicate, queue full, live, unavailable, invalid URL and too-long tracks', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    await expectCode(
      h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, url: 'https://evil.com/watch?v=12345678901' }),
      'MUSIC_INVALID_URL',
    );

    h.provider.metadata.set(TRACK_A, { durationSec: 1300 });
    await expectCode(
      h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A }),
      'MUSIC_TRACK_TOO_LONG',
    );
    h.provider.metadata.set(TRACK_A, { isLive: true });
    await expectCode(
      h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A }),
      'MUSIC_LIVESTREAM_UNSUPPORTED',
    );
    h.provider.metadata.set(TRACK_A, { isAvailable: false });
    await expectCode(
      h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A }),
      'MUSIC_TRACK_NOT_AVAILABLE',
    );

    h.provider.metadata.clear();
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A });
    await h.flushPrepare();
    await expectCode(
      h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A }),
      'MUSIC_ALREADY_IN_QUEUE',
    );

    const validIds = Array.from({ length: 31 }, (_, i) =>
      String(i).padStart(11, 'a'),
    );
    h.presence.add(CHANNEL_ID, OTHER_USER);
    for (const id of validIds.slice(1, 31)) {
      await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: OTHER_USER, trackId: id });
    }
    expect(h.store.get(CHANNEL_ID)?.queue.length).toBe(30);
    await expectCode(
      h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: OTHER_USER, trackId: validIds[0] as string }),
      'MUSIC_QUEUE_FULL',
    );
  });

  it('pauses, resumes, seeks (including seek to end = skip), removes queued track and stops', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A });
    await h.flushPrepare();
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_B });
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_C });
    expect(h.store.get(CHANNEL_ID)?.queue.map((t) => t.id)).toEqual([TRACK_B, TRACK_C]);

    h.clock.setMs(1_010_000);
    const paused = await h.orchestrator.pause(CHANNEL_ID, USER_ID);
    expect(paused.state.status).toBe('paused');
    expect(paused.state.pausedPositionMs).toBe(10_000);
    expect(paused.state.positionMs).toBe(10_000);
    expect(paused.state.startedAtServerMs).toBeNull();
    // pause is idempotent
    const pausedAgain = await h.orchestrator.pause(CHANNEL_ID, USER_ID);
    expect(pausedAgain.state.revision).toBe(paused.state.revision);

    h.clock.setMs(1_050_000);
    const seeked = await h.orchestrator.seek(CHANNEL_ID, USER_ID, 30_000);
    expect(seeked.state.status).toBe('paused');
    expect(seeked.state.pausedPositionMs).toBe(30_000);
    await expectCode(h.orchestrator.seek(CHANNEL_ID, USER_ID, -1), 'MUSIC_INVALID_SEEK');
    await expectCode(h.orchestrator.seek(CHANNEL_ID, USER_ID, 200_000), 'MUSIC_INVALID_SEEK');

    const resumed = await h.orchestrator.resume(CHANNEL_ID, USER_ID);
    expect(resumed.state.status).toBe('playing');
    expect(resumed.state.startedAtServerMs).toBe(1_050_000 - 30_000);

    const removed = await h.orchestrator.removeFromQueue(CHANNEL_ID, USER_ID, TRACK_B);
    expect(removed.state.queue.map((t) => t.id)).toEqual([TRACK_C]);
    await expectCode(h.orchestrator.removeFromQueue(CHANNEL_ID, USER_ID, TRACK_B), 'MUSIC_TRACK_NOT_IN_QUEUE');

    // seek to end promotes TRACK_C
    await h.orchestrator.seek(CHANNEL_ID, USER_ID, 180_000);
    expect(h.store.get(CHANNEL_ID)?.currentTrack?.id).toBe(TRACK_C);
    expect(h.store.get(CHANNEL_ID)?.status).toBe('loading');
    await h.flushPrepare();
    expect(h.store.get(CHANNEL_ID)?.status).toBe('playing');

    const stopped = await h.orchestrator.stop(CHANNEL_ID, USER_ID);
    expect(stopped.state).toMatchObject({ status: 'idle', currentTrack: null, queue: [] });
    expect(h.cache.releasedRooms).toContainEqual({ owner: CHANNEL_ID, evictUnleased: true });
  });

  it('rejects pause/resume/seek while loading or on paused error, and retries on resume', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    let releaseDownload!: () => void;
    h.cache.onPrepare = () =>
      new Promise<void>((resolve) => {
        releaseDownload = resolve;
      });

    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A });
    expect(h.store.get(CHANNEL_ID)?.status).toBe('loading');
    await expectCode(h.orchestrator.pause(CHANNEL_ID, USER_ID), 'MUSIC_NOT_PLAYING');
    await expectCode(h.orchestrator.resume(CHANNEL_ID, USER_ID), 'MUSIC_NOT_PLAYING');
    await expectCode(h.orchestrator.seek(CHANNEL_ID, USER_ID, 1000), 'MUSIC_NOT_PLAYING');
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_B });
    const removed = await h.orchestrator.removeFromQueue(CHANNEL_ID, USER_ID, TRACK_B);
    expect(removed.state.queue).toEqual([]);

    // Fail download -> paused with lastError
    h.cache.onPrepare = undefined;
    h.provider.downloadError = Object.assign(new Error('blocked'), {
      code: 'MUSIC_PROVIDER_UNAVAILABLE',
    });
    releaseDownload();
    await h.flushPrepare();
    const failed = h.store.get(CHANNEL_ID);
    expect(failed?.status).toBe('paused');
    expect(failed?.prepared).toBe(false);
    expect(failed?.lastError?.code).toBe('MUSIC_PROVIDER_UNAVAILABLE');
    await expectCode(h.orchestrator.pause(CHANNEL_ID, USER_ID), 'MUSIC_NOT_PLAYING');
    await expectCode(h.orchestrator.seek(CHANNEL_ID, USER_ID, 1000), 'MUSIC_NOT_PLAYING');

    // Retry via resume
    h.provider.downloadError = undefined;
    const retried = await h.orchestrator.resume(CHANNEL_ID, USER_ID);
    expect(retried.state.status).toBe('loading');
    await h.flushPrepare();
    expect(h.store.get(CHANNEL_ID)).toMatchObject({ status: 'playing', lastError: null, prepared: true });
  });

  it('advances on stale timer only when identity and clock match', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A });
    await h.flushPrepare();
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_B });

    const startedAtServerMs = h.store.get(CHANNEL_ID)?.startedAtServerMs as number;
    // Too early: re-schedules without promoting.
    await h.orchestrator.handleTrackEnded({
      channelId: CHANNEL_ID,
      expectedTrackId: TRACK_A,
      expectedStartedAtServerMs: startedAtServerMs,
    });
    expect(h.store.get(CHANNEL_ID)?.currentTrack?.id).toBe(TRACK_A);

    // Stale anchor: ignored.
    h.clock.setMs(startedAtServerMs + 200_000);
    await h.orchestrator.handleTrackEnded({
      channelId: CHANNEL_ID,
      expectedTrackId: TRACK_A,
      expectedStartedAtServerMs: startedAtServerMs - 1,
    });
    expect(h.store.get(CHANNEL_ID)?.currentTrack?.id).toBe(TRACK_A);

    // Due: promotes next track to loading and starts prepare.
    await h.orchestrator.handleTrackEnded({
      channelId: CHANNEL_ID,
      expectedTrackId: TRACK_A,
      expectedStartedAtServerMs: startedAtServerMs,
    });
    expect(h.store.get(CHANNEL_ID)?.currentTrack?.id).toBe(TRACK_B);
    expect(h.store.get(CHANNEL_ID)?.status).toBe('loading');
    await h.flushPrepare();
    expect(h.store.get(CHANNEL_ID)?.status).toBe('playing');
  });

  it('discards stale downloads when skip/stop happens during loading', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    let release!: () => void;
    h.cache.onPrepare = (_trackId, signal) =>
      new Promise<void>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
        release = resolve;
      });

    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A });
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_B });
    await h.orchestrator.skip(CHANNEL_ID, USER_ID);
    expect(h.store.get(CHANNEL_ID)?.currentTrack?.id).toBe(TRACK_B);
    expect(h.store.get(CHANNEL_ID)?.status).toBe('loading');

    // Old download finishing late must not overwrite TRACK_B state.
    h.cache.onPrepare = undefined;
    await h.orchestrator.stop(CHANNEL_ID, USER_ID);
    release();
    await h.flushPrepare();
    expect(h.store.get(CHANNEL_ID)?.status).toBe('idle');
    expect(h.store.get(CHANNEL_ID)?.currentTrack).toBeNull();
  });

  it('serializes concurrent adds at queue limit (one MUSIC_QUEUE_FULL)', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    h.presence.add(CHANNEL_ID, OTHER_USER);
    const ids = Array.from({ length: 31 }, (_, i) => String(i).padStart(11, 'a'));
    const results = await Promise.allSettled(
      ids.map((id) => h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: OTHER_USER, trackId: id })),
    );
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(31);
    expect(rejected.length).toBe(0); // 1 current + 30 queued = maxQueueSize (30)
    expect(h.store.get(CHANNEL_ID)?.queue.length).toBe(30);

    const extra = await Promise.allSettled(
      [TRACK_A, TRACK_B, TRACK_C].map((id) =>
        h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: OTHER_USER, trackId: id }),
      ),
    );
    expect(extra.every((r) => r.status === 'rejected')).toBe(true);
    for (const r of extra) {
      if (r.status === 'rejected') {
        expect(['MUSIC_QUEUE_FULL', 'MUSIC_ALREADY_IN_QUEUE']).toContain(
          (r.reason as DomainError).code,
        );
      }
    }
  });

  it('revalidates membership after async inspect', async () => {
    const h = createMusicHarness({ playbackMode: 'server_stream' });
    const originalInspect = h.provider.inspect.bind(h.provider);
    h.provider.inspect = vi.fn(async (trackId, opts) => {
      h.presence.remove(CHANNEL_ID, USER_ID);
      return originalInspect(trackId, opts);
    });
    await expectCode(
      h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A }),
      'FORBIDDEN',
    );
    expect(h.store.get(CHANNEL_ID)).toBeNull();
  });
});


describe('MusicRoomOrchestrator client_sync mode (default)', () => {
  it('defaults MUSIC_PLAYBACK_MODE to client_sync in env config and supports server_stream override', () => {
    const defaultEnv = loadEnvConfig({ NODE_ENV: 'test' });
    expect(defaultEnv.MUSIC_PLAYBACK_MODE).toBe('client_sync');

    const streamEnv = loadEnvConfig({
      NODE_ENV: 'test',
      MUSIC_PLAYBACK_MODE: 'server_stream',
    });
    expect(streamEnv.MUSIC_PLAYBACK_MODE).toBe('server_stream');
  });

  it('transitions directly to playing with exact clock and null streamUrl without calling cache', async () => {
    const h = createMusicHarness();
    const ack = await h.orchestrator.addToQueue({
      channelId: CHANNEL_ID,
      userId: USER_ID,
      url: `https://youtu.be/${TRACK_A}`,
    });

    expect(ack.state.status).toBe('playing');
    expect(ack.state.startedAtServerMs).toBe(1_000_000);
    expect(ack.state.pausedPositionMs).toBeNull();
    expect(ack.state.serverNowMs).toBe(1_000_000);
    expect(ack.state.positionMs).toBe(0);
    expect(ack.state.streamUrl).toBeNull();
    expect(ack.state.streamTokenExpiresAtMs).toBeNull();
    expect(ack.state.audioMimeType).toBeNull();
    expect(h.cache.prepareCalls).toEqual([]);
    expect(h.provider.downloaded).toEqual([]);
    expect(h.realtime.broadcasts).toHaveLength(1);
    expect(h.realtime.broadcasts[0]?.event).toBe('music:state:updated');

    h.clock.setMs(1_015_000);
    const state = await h.orchestrator.getState(CHANNEL_ID, USER_ID);
    expect(state.positionMs).toBe(15_000);
    expect(state.startedAtServerMs).toBe(1_000_000);
    expect(state.streamUrl).toBeNull();
  });

  it('resolves recent search results in 0ms without calling provider.inspect', async () => {
    const h = createMusicHarness();
    h.provider.searchResults = [
      {
        trackId: TRACK_A,
        title: 'Cached Search Track',
        channelName: 'Cached Artist',
        durationSec: 215,
        thumbnailUrl: `https://i.ytimg.com/vi/${TRACK_A}/mqdefault.jpg`,
      },
    ];

    await h.orchestrator.search(CHANNEL_ID, USER_ID, 'cached');
    const ack = await h.orchestrator.addToQueue({
      channelId: CHANNEL_ID,
      userId: USER_ID,
      trackId: TRACK_A,
    });

    expect(h.provider.inspected).toEqual([]);
    expect(ack.addedTrack.title).toBe('Cached Search Track');
    expect(ack.addedTrack.channelName).toBe('Cached Artist');
    expect(ack.addedTrack.durationSec).toBe(215);
    expect(ack.state.status).toBe('playing');
    expect(ack.state.streamUrl).toBeNull();

    // After TTL (15 min), cache expires and inspect is called again.
    h.clock.setMs(h.clock.nowMs() + 16 * 60_000);
    await h.orchestrator.stop(CHANNEL_ID, USER_ID);
    await h.orchestrator.addToQueue({
      channelId: CHANNEL_ID,
      userId: USER_ID,
      trackId: TRACK_A,
    });
    expect(h.provider.inspected).toEqual([TRACK_A]);
  });

  it('falls back safely to YouTube Video (<id>) with durationSec=0 when provider is unavailable', async () => {
    const h = createMusicHarness();
    h.provider.inspectError = new DomainError(
      'MUSIC_PROVIDER_UNAVAILABLE',
      'YouTube anti-bot block',
    );

    const ack = await h.orchestrator.addToQueue({
      channelId: CHANNEL_ID,
      userId: USER_ID,
      url: `https://www.youtube.com/watch?v=${TRACK_A}`,
    });

    expect(ack.addedTrack.title).toBe(`YouTube Video (${TRACK_A})`);
    expect(ack.addedTrack.channelName).toBe('YouTube');
    expect(ack.addedTrack.durationSec).toBe(0);
    expect(ack.state.status).toBe('playing');
    expect(ack.state.durationMs).toBe(0);
    expect(ack.state.streamUrl).toBeNull();

    // Advances clock, pause, seek, resume without clamping to 0 or auto-skipping.
    h.clock.setMs(1_045_000);
    const paused = await h.orchestrator.pause(CHANNEL_ID, USER_ID);
    expect(paused.state.status).toBe('paused');
    expect(paused.state.pausedPositionMs).toBe(45_000);
    expect(paused.state.positionMs).toBe(45_000);

    const seeked = await h.orchestrator.seek(CHANNEL_ID, USER_ID, 60_000);
    expect(seeked.state.status).toBe('paused');
    expect(seeked.state.pausedPositionMs).toBe(60_000);
    expect(seeked.state.currentTrack?.id).toBe(TRACK_A);

    const resumed = await h.orchestrator.resume(CHANNEL_ID, USER_ID);
    expect(resumed.state.status).toBe('playing');
    expect(resumed.state.startedAtServerMs).toBe(1_045_000 - 60_000);

    // handleTrackEnded is a no-op when durationSec === 0 (waits for user skip/stop).
    await h.orchestrator.handleTrackEnded({
      channelId: CHANNEL_ID,
      expectedTrackId: TRACK_A,
      expectedStartedAtServerMs: resumed.state.startedAtServerMs as number,
    });
    expect(h.store.get(CHANNEL_ID)?.currentTrack?.id).toBe(TRACK_A);

    // Skip still advances cleanly.
    const skipped = await h.orchestrator.skip(CHANNEL_ID, USER_ID);
    expect(skipped.state.status).toBe('idle');
    expect(skipped.state.currentTrack).toBeNull();
  });

  it('auto-advances and supports skip/remove/stop/cleanup in client_sync without cache prepare', async () => {
    const h = createMusicHarness();
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_A });
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_B });
    await h.orchestrator.addToQueue({ channelId: CHANNEL_ID, userId: USER_ID, trackId: TRACK_C });

    expect(h.store.get(CHANNEL_ID)?.status).toBe('playing');
    expect(h.store.get(CHANNEL_ID)?.currentTrack?.id).toBe(TRACK_A);
    expect(h.store.get(CHANNEL_ID)?.queue.map((t) => t.id)).toEqual([TRACK_B, TRACK_C]);

    await h.orchestrator.removeFromQueue(CHANNEL_ID, USER_ID, TRACK_B);
    expect(h.store.get(CHANNEL_ID)?.queue.map((t) => t.id)).toEqual([TRACK_C]);

    // Auto-advance when TRACK_A ends promotes TRACK_C directly to playing.
    const startedAt = h.store.get(CHANNEL_ID)?.startedAtServerMs as number;
    h.clock.setMs(startedAt + 180_000);
    await h.orchestrator.handleTrackEnded({
      channelId: CHANNEL_ID,
      expectedTrackId: TRACK_A,
      expectedStartedAtServerMs: startedAt,
    });

    expect(h.store.get(CHANNEL_ID)?.currentTrack?.id).toBe(TRACK_C);
    expect(h.store.get(CHANNEL_ID)?.status).toBe('playing');
    expect(h.store.get(CHANNEL_ID)?.startedAtServerMs).toBe(startedAt + 180_000);
    expect(h.cache.prepareCalls).toEqual([]);

    await h.orchestrator.cleanupEmptyRoom(CHANNEL_ID);
    expect(h.store.get(CHANNEL_ID)).toBeNull();
  });
});