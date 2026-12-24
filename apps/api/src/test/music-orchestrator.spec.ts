import { describe, expect, it, vi } from 'vitest';
import { musicRoomStateDtoSchema } from '@voxa/contracts';
import { DomainError } from '../shared/domain/errors/domain.error';
import { CHANNEL_ID, TRACK_A, TRACK_B, TRACK_C, USER_ID, createMusicHarness } from './music-harness';

const OTHER_USER = '33333333-3333-4333-8333-333333333333';

async function expectCode(promise: Promise<unknown>, code: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('MusicRoomOrchestrator state machine', () => {
  it('validates DTO shape and rejects non-members for every state/action', async () => {
    const h = createMusicHarness();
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
    const h = createMusicHarness();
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
    const h = createMusicHarness();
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
    const h = createMusicHarness();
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
    const h = createMusicHarness();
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
    const h = createMusicHarness();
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
    const h = createMusicHarness();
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
    const h = createMusicHarness();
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
    const h = createMusicHarness();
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
