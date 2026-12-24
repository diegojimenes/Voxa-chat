import { describe, expect, it } from 'vitest';
import { CleanupEmptyRoomMusicUseCase } from '../modules/music/application/use-cases/cleanup-empty-room-music.use-case';
import { MusicRoomLifecycleListener } from '../modules/music/infrastructure/voice/music-room-lifecycle.listener';
import { InMemoryVoiceRoomLifecycleBus } from '../modules/voice/infrastructure/events/in-memory-voice-room-lifecycle.bus';
import { CHANNEL_ID, TRACK_A, USER_ID, createMusicHarness } from './music-harness';

describe('Music lifecycle cleanup', () => {
  it('clears room state, runtime timers and cache leases on voice room empty events', async () => {
    const harness = createMusicHarness();
    const bus = new InMemoryVoiceRoomLifecycleBus();
    const cleanup = new CleanupEmptyRoomMusicUseCase(harness.orchestrator);
    const listener = new MusicRoomLifecycleListener(bus, cleanup);
    listener.onModuleInit();

    await harness.orchestrator.addToQueue({
      channelId: CHANNEL_ID,
      userId: USER_ID,
      trackId: TRACK_A,
    });
    await harness.flushPrepare();
    expect(harness.store.get(CHANNEL_ID)?.status).toBe('playing');
    const broadcastsBefore = harness.realtime.broadcasts.length;

    bus.notifyRoomEmpty({ channelId: CHANNEL_ID, reason: 'left' });
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setImmediate(r));
    }
    expect(harness.store.get(CHANNEL_ID)).toBeNull();
    expect(harness.cache.releasedRooms).toContainEqual({
      owner: CHANNEL_ID,
      evictUnleased: true,
    });

    // Disposed track-end timer must not promote or broadcast after cleanup.
    harness.clock.setMs(harness.clock.nowMs() + 300_000);
    await new Promise((r) => setTimeout(r, 20));
    expect(harness.realtime.broadcasts.length).toBe(broadcastsBefore);

    listener.onModuleDestroy();
    bus.notifyRoomEmpty({ channelId: CHANNEL_ID, reason: 'disconnect' });
    await new Promise((r) => setImmediate(r));
  });
});
