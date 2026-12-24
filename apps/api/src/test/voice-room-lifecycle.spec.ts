import { describe, expect, it, vi } from 'vitest';
import {
  CleanupStaleVoiceSessionsUseCase,
} from '../modules/voice/application/use-cases/cleanup-stale-voice-sessions.use-case';
import { JoinVoiceRoomUseCase } from '../modules/voice/application/use-cases/join-voice-room.use-case';
import { LeaveVoiceRoomUseCase } from '../modules/voice/application/use-cases/leave-voice-room.use-case';
import { InMemoryVoiceRoomLifecycleBus } from '../modules/voice/infrastructure/events/in-memory-voice-room-lifecycle.bus';
import { InMemoryVoiceRoomStore } from '../modules/voice/infrastructure/state/in-memory-voice-room.store';
import { FakeRealtime, fakeClock } from './music-harness';
import type { IceConfigPort } from '../modules/voice/domain/ports/ice-config.port';
import type { UserProfileReaderPort } from '../modules/auth/domain/ports/user-profile-reader.port';

const CHANNEL_A = '11111111-1111-4111-8111-111111111111';
const CHANNEL_B = '22222222-2222-4222-8222-222222222222';
const USER_1 = '33333333-3333-4333-8333-333333333333';
const USER_2 = '44444444-4444-4444-8444-444444444444';

const iceConfig: IceConfigPort = { getIceServers: () => [] };
const profiles: UserProfileReaderPort = {
  findPublicById: async (userId) => ({
    id: userId,
    username: 'user',
    displayName: 'User',
    avatarUrl: null,
    online: true,
  }),
  findPublicByIds: async () => new Map(),
};

function makeSession() {
  const store = new InMemoryVoiceRoomStore();
  const realtime = new FakeRealtime();
  const clock = fakeClock();
  const bus = new InMemoryVoiceRoomLifecycleBus();
  const leave = new LeaveVoiceRoomUseCase(store, realtime, bus);
  const join = new JoinVoiceRoomUseCase(
    store,
    iceConfig,
    profiles,
    realtime,
    clock,
    10,
    undefined,
    undefined,
    bus,
  );
  const cleanup = new CleanupStaleVoiceSessionsUseCase(store, realtime, clock, 30_000, bus);
  return { store, realtime, clock, bus, leave, join, cleanup };
}

describe('VoiceRoomLifecyclePort notifications', () => {
  it('notifies only when the last human leaves (leave, disconnect, replaced, stale_timeout)', async () => {
    const s = makeSession();
    const events: Array<{ channelId: string; reason: string }> = [];
    s.bus.subscribeToRoomEmpty((event) => {
      events.push(event);
    });

    await s.join.execute({ channelId: CHANNEL_A, userId: USER_1, socketId: 'sock-1' });
    await s.join.execute({ channelId: CHANNEL_A, userId: USER_2, socketId: 'sock-2' });
    await s.leave.execute({ channelId: CHANNEL_A, userId: USER_1 });
    await new Promise((r) => setImmediate(r));
    expect(events).toEqual([]);

    await s.leave.execute({ channelId: CHANNEL_A, userId: USER_2 });
    await new Promise((r) => setImmediate(r));
    expect(events).toEqual([{ channelId: CHANNEL_A, reason: 'left' }]);

    await s.join.execute({ channelId: CHANNEL_A, userId: USER_1, socketId: 'sock-3' });
    await s.leave.executeOnDisconnect('sock-3');
    await new Promise((r) => setImmediate(r));
    expect(events.at(-1)).toEqual({ channelId: CHANNEL_A, reason: 'disconnect' });

    await s.join.execute({ channelId: CHANNEL_A, userId: USER_1, socketId: 'sock-4' });
    await s.join.execute({ channelId: CHANNEL_B, userId: USER_1, socketId: 'sock-4' });
    await new Promise((r) => setImmediate(r));
    expect(events.at(-1)).toEqual({ channelId: CHANNEL_A, reason: 'replaced' });

    s.clock.setMs(s.clock.nowMs() + 100_000);
    await s.cleanup.execute();
    await new Promise((r) => setImmediate(r));
    expect(events.at(-1)).toEqual({ channelId: CHANNEL_B, reason: 'stale_timeout' });
  });

  it('isolates listener failures and supports unsubscribe', async () => {
    const bus = new InMemoryVoiceRoomLifecycleBus();
    const good = vi.fn();
    const bad = vi.fn(() => {
      throw new Error('listener boom');
    });
    const unsubscribe = bus.subscribeToRoomEmpty(bad);
    bus.subscribeToRoomEmpty(good);
    bus.notifyRoomEmpty({ channelId: CHANNEL_A, reason: 'left' });
    await new Promise((r) => setImmediate(r));
    expect(good).toHaveBeenCalledTimes(1);
    unsubscribe();
    bus.notifyRoomEmpty({ channelId: CHANNEL_A, reason: 'left' });
    await new Promise((r) => setImmediate(r));
    expect(good).toHaveBeenCalledTimes(2);
    expect(bad).toHaveBeenCalledTimes(1);
  });
});
