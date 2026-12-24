import { VOICE_WS_EVENTS } from '@voxa/contracts';
import { describe, expect, it } from 'vitest';
import type { ChannelAccessPort } from '../../../shared/domain/ports/channel-access.port';
import type { ClockPort } from '../../../shared/domain/ports/clock.port';
import type { RealtimeEmitterPort } from '../../../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../../auth/domain/ports/user-profile-reader.port';
import type { IceConfigPort } from '../domain/ports/ice-config.port';
import { InMemoryVoiceRoomStore } from '../infrastructure/state/in-memory-voice-room.store';
import { CleanupStaleVoiceSessionsUseCase } from './use-cases/cleanup-stale-voice-sessions.use-case';
import { JoinVoiceRoomUseCase } from './use-cases/join-voice-room.use-case';
import { LeaveVoiceRoomUseCase } from './use-cases/leave-voice-room.use-case';
import { ProcessVoiceHeartbeatUseCase } from './use-cases/process-voice-heartbeat.use-case';
import { RelayWebRtcSignalUseCase } from './use-cases/relay-webrtc-signal.use-case';
import { StartScreenShareUseCase } from './use-cases/start-screen-share.use-case';
import { StopScreenShareUseCase } from './use-cases/stop-screen-share.use-case';

const CH_A = '11111111-1111-4111-8111-111111111111';
const CH_B = '22222222-2222-4222-8222-222222222222';
const GRP_1 = '33333333-3333-4333-8333-333333333333';

function userId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function makeHarness() {
  let nowMs = 1_700_000_000_000;
  const clock: ClockPort = {
    now: () => new Date(nowMs),
    nowIso: () => new Date(nowMs).toISOString(),
    nowMs: () => nowMs,
  };

  const emitted: Array<{ target: string; event: string; payload: unknown }> = [];
  const realtime: RealtimeEmitterPort = {
    emitToUser: (u, e, p) => emitted.push({ target: `user:${u}`, event: e, payload: p }),
    emitToSocket: (s, e, p) => emitted.push({ target: `socket:${s}`, event: e, payload: p }),
    emitToGroup: (g, e, p) => emitted.push({ target: `group:${g}`, event: e, payload: p }),
    emitToChannel: (c, e, p) => emitted.push({ target: `channel:${c}`, event: e, payload: p }),
    emitToVoiceRoom: (c, e, p) => emitted.push({ target: `voice:${c}`, event: e, payload: p }),
    emitToAllAuthenticated: (e, p) => emitted.push({ target: 'all', event: e, payload: p }),
    joinSocketToRoom: () => {},
    leaveSocketFromRoom: () => {},
    joinUserSocketsToRoom: () => {},
    leaveUserSocketsFromRoom: () => {},
    disconnectUserSockets: () => {},
  };

  const store = new InMemoryVoiceRoomStore();
  const iceConfig: IceConfigPort = {
    getIceServers: () => [{ urls: ['stun:stun.l.google.com:19302'] }],
  };

  const profiles: UserProfileReaderPort = {
    findPublicById: async (id) => ({
      id,
      username: `user_${id.slice(-2)}`,
      displayName: `User ${id.slice(-2)}`,
      avatarUrl: null,
      online: true,
    }),
    findPublicByIds: async (ids) => {
      const m = new Map();
      for (const id of ids) {
        m.set(id, {
          id,
          username: `user_${id.slice(-2)}`,
          displayName: `User ${id.slice(-2)}`,
          avatarUrl: null,
          online: true,
        });
      }
      return m;
    },
  };

  const channelAccess: ChannelAccessPort = {
    findChannelById: async (id) => ({
      id,
      groupId: GRP_1,
      name: id === CH_A ? 'Sala A' : 'Sala B',
      type: 'VOICE',
      maxParticipants: 10,
    }),
    assertChannelAccess: async (id) => ({
      id,
      groupId: GRP_1,
      name: id === CH_A ? 'Sala A' : 'Sala B',
      type: 'VOICE',
      maxParticipants: 10,
    }),
  };

  return {
    store,
    emitted,
    advanceMs: (delta: number) => {
      nowMs += delta;
    },
    join: new JoinVoiceRoomUseCase(
      store,
      iceConfig,
      profiles,
      realtime,
      clock,
      10,
      channelAccess,
    ),
    leave: new LeaveVoiceRoomUseCase(store, realtime),
    startScreen: new StartScreenShareUseCase(store, realtime),
    stopScreen: new StopScreenShareUseCase(store, realtime),
    heartbeat: new ProcessVoiceHeartbeatUseCase(store, clock),
    cleanup: new CleanupStaleVoiceSessionsUseCase(store, realtime, clock, 30_000),
    relay: new RelayWebRtcSignalUseCase(store, realtime),
  };
}

describe('Voice domain & application use cases (P0 scenarios)', () => {
  it('VOZ-01/02/03: enforces atomic 10-user capacity under Promise.all race', async () => {
    const h = makeHarness();

    // Fill 9 seats
    for (let i = 1; i <= 9; i++) {
      await h.join.execute({
        channelId: CH_A,
        userId: userId(i),
        socketId: `sock-${i}`,
      });
    }
    expect(h.store.getParticipantCount(CH_A)).toBe(9);

    // 4 users race simultaneously for the 10th seat
    const results = await Promise.allSettled(
      [10, 11, 12, 13].map((n) =>
        h.join.execute({
          channelId: CH_A,
          userId: userId(n),
          socketId: `sock-${n}`,
        }),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(3);
    for (const r of rejected) {
      if (r.status === 'rejected') {
        expect(r.reason).toMatchObject({ code: 'VOICE_ROOM_FULL' });
      }
    }
    expect(h.store.getParticipantCount(CH_A)).toBe(10);
  });

  it('CB05: moving to a full destination room fails WITHOUT kicking user from current room', async () => {
    const h = makeHarness();

    // User 99 is in CH_A
    await h.join.execute({ channelId: CH_A, userId: userId(99), socketId: 'sock-99' });

    // Fill CH_B with 10 other users
    for (let i = 1; i <= 10; i++) {
      await h.join.execute({
        channelId: CH_B,
        userId: userId(i),
        socketId: `sock-b-${i}`,
      });
    }

    // User 99 tries to switch to full CH_B -> must fail and remain in CH_A
    await expect(
      h.join.execute({ channelId: CH_B, userId: userId(99), socketId: 'sock-99' }),
    ).rejects.toMatchObject({ code: 'VOICE_ROOM_FULL' });

    expect(h.store.isUserInRoom(CH_A, userId(99))).toBe(true);
    expect(h.store.isUserInRoom(CH_B, userId(99))).toBe(false);
    expect(h.store.getParticipantCount(CH_A)).toBe(1);
    expect(h.store.getParticipantCount(CH_B)).toBe(10);
  });

  it('VOZ-05: same user reconnecting on a second socket replaces atomically without taking 2 seats', async () => {
    const h = makeHarness();
    for (let i = 1; i <= 10; i++) {
      await h.join.execute({
        channelId: CH_A,
        userId: userId(i),
        socketId: `sock-${i}`,
      });
    }

    // User 3 reconnects on a new tab even when room is 10/10
    await h.join.execute({
      channelId: CH_A,
      userId: userId(3),
      socketId: 'sock-3-tab2',
    });

    expect(h.store.getParticipantCount(CH_A)).toBe(10);
    expect(h.store.getParticipantSocketInRoom(CH_A, userId(3))).toBe('sock-3-tab2');
    expect(
      h.emitted.some(
        (e) =>
          e.target === 'socket:sock-3' && e.event === VOICE_WS_EVENTS.SESSION_REPLACED,
      ),
    ).toBe(true);

    // Disconnecting old socket must NOT kick the new tab
    await h.leave.executeOnDisconnect('sock-3');
    expect(h.store.isUserInRoom(CH_A, userId(3))).toBe(true);
  });

  it('SCR-03/04: enforces atomic single screen share lock and releases it on disconnect', async () => {
    const h = makeHarness();
    await h.join.execute({ channelId: CH_A, userId: userId(1), socketId: 'sock-1' });
    await h.join.execute({ channelId: CH_A, userId: userId(2), socketId: 'sock-2' });

    const race = await Promise.allSettled([
      h.startScreen.execute({ channelId: CH_A, userId: userId(1) }),
      h.startScreen.execute({ channelId: CH_A, userId: userId(2) }),
    ]);

    expect(race.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(race.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const winnerId = h.store.getRoomState(CH_A).activeScreenShareUserId!;
    const winnerSock = winnerId === userId(1) ? 'sock-1' : 'sock-2';
    const loserId = winnerId === userId(1) ? userId(2) : userId(1);

    // Abrupt disconnect of sharer releases seat AND screen share lock
    await h.leave.executeOnDisconnect(winnerSock);
    expect(h.store.getRoomState(CH_A).activeScreenShareUserId).toBeNull();
    expect(
      h.emitted.some(
        (e) =>
          e.event === VOICE_WS_EVENTS.SCREEN_STOPPED &&
          (e.payload as { reason: string }).reason === 'disconnect',
      ),
    ).toBe(true);

    // Remaining peer can now start sharing
    await h.startScreen.execute({ channelId: CH_A, userId: loserId });
    expect(h.store.getRoomState(CH_A).activeScreenShareUserId).toBe(loserId);
    await h.stopScreen.execute({ channelId: CH_A, userId: loserId });
    expect(h.store.getRoomState(CH_A).activeScreenShareUserId).toBeNull();
  });

  it('VOZ-04: heartbeat keeps active users alive while sweeper evicts timed-out sessions and frees screen lock', async () => {
    const h = makeHarness();
    await h.join.execute({ channelId: CH_A, userId: userId(1), socketId: 'sock-1' });
    await h.join.execute({ channelId: CH_A, userId: userId(2), socketId: 'sock-2' });
    await h.startScreen.execute({ channelId: CH_A, userId: userId(2) });

    // 20s later: user 1 sends heartbeat, user 2 does not
    h.advanceMs(20_000);
    await h.heartbeat.execute({
      channelId: CH_A,
      userId: userId(1),
      socketId: 'sock-1',
    });

    // 15s later (35s since user 2 joined, 15s since user 1 heartbeat)
    h.advanceMs(15_000);
    const evicted = await h.cleanup.execute();

    expect(evicted).toBe(1);
    expect(h.store.isUserInRoom(CH_A, userId(1))).toBe(true);
    expect(h.store.isUserInRoom(CH_A, userId(2))).toBe(false);
    expect(h.store.getRoomState(CH_A).activeScreenShareUserId).toBeNull();
    expect(
      h.emitted.some(
        (e) =>
          e.event === VOICE_WS_EVENTS.PEER_LEFT &&
          (e.payload as { reason: string }).reason === 'timeout',
      ),
    ).toBe(true);
  });

  it('VOZ-08: rejects WebRTC signaling from non-participants or to absent targets', async () => {
    const h = makeHarness();
    await h.join.execute({ channelId: CH_A, userId: userId(1), socketId: 'sock-1' });

    await expect(
      h.relay.relayOffer({
        channelId: CH_A,
        fromUserId: userId(9),
        targetUserId: userId(1),
        sdp: { type: 'offer', sdp: 'v=0' },
        reason: 'initial',
      }),
    ).rejects.toMatchObject({ code: 'VOICE_NOT_IN_ROOM' });

    await expect(
      h.relay.relayOffer({
        channelId: CH_A,
        fromUserId: userId(1),
        targetUserId: userId(2),
        sdp: { type: 'offer', sdp: 'v=0' },
        reason: 'initial',
      }),
    ).rejects.toMatchObject({ code: 'VOICE_PEER_NOT_IN_ROOM' });
  });
});
