import 'reflect-metadata';
import type { AddressInfo } from 'node:net';
import { Global, Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  VOICE_WS_EVENTS,
  type VoiceJoinAckData,
  type VoiceSignalOfferEvent,
  type WsAck,
} from '@voxa/contracts';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configureApp } from '../../bootstrap';
import { DomainError } from '../../shared/domain/errors/domain.error';
import {
  CHANNEL_ACCESS_PORT,
  type ChannelAccessPort,
} from '../../shared/domain/ports/channel-access.port';
import {
  GROUP_MEMBERSHIP_CHECKER_PORT,
  type GroupMembershipCheckerPort,
} from '../../shared/domain/ports/group-membership-checker.port';
import {
  ENV_CONFIG,
  loadEnvConfig,
  type EnvConfig,
} from '../../shared/infrastructure/config/env.config';
import { DatabaseModule } from '../../shared/infrastructure/database/database.module';
import { RealtimeModule } from '../../shared/infrastructure/realtime/realtime.module';
import { AuthModule } from '../auth/auth.module';
import { VoiceModule } from './voice.module';

const VOICE_CHANNEL_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TEXT_CHANNEL_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const GROUP_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function emitAck<T>(socket: Socket, event: string, payload: unknown): Promise<WsAck<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack: WsAck<T>) => resolve(ack));
  });
}

describe('VoiceModule REST & Socket.IO Integration (isolated with bridge mocks)', () => {
  let app: INestApplication;
  let baseUrl: string;  const inviteAdminSecret = 'test-invite-admin-secret-32-character-long';

  async function issueInviteCode(): Promise<string> {
    const response = await fetch(`${baseUrl}/auth/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-invite-admin-secret': inviteAdminSecret },
      body: JSON.stringify({ count: 1 }),
    });
    if (!response.ok) throw new Error(`Could not create test invite: ${response.status}`);
    return ((await response.json()) as { codes: string[] }).codes[0]!;
  }
  let wsUrl: string;
  const allowedMembers = new Set<string>();
  const openSockets: Socket[] = [];

  async function registerAndConnect(idx: number, addToGroup = true) {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: await issueInviteCode(),
        username: `voice_user_${idx}`,
        displayName: `Voice User ${idx}`,
        email: `voice${idx}@voxa.dev`,
        password: 'Password123',
      }),
    });
    const body = (await res.json()) as {
      accessToken: string;
      user: { id: string; username: string };
    };
    if (addToGroup) {
      allowedMembers.add(body.user.id);
    }

    const socket = await new Promise<Socket>((resolve, reject) => {
      const s = io(wsUrl, {
        auth: { token: body.accessToken },
        reconnection: false,
        transports: ['websocket'],
      });
      s.on('connect', () => resolve(s));
      s.on('connect_error', (err) => reject(err));
    });
    openSockets.push(socket);
    return { token: body.accessToken, user: body.user, socket };
  }

  beforeAll(async () => {
    const testEnv: EnvConfig = loadEnvConfig({
      PORT: 0,
      SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: 'test-invite-admin-secret-32-character-long',
      JWT_SECRET: 'voice-integration-secret-at-least-32-chars',
      CORS_ORIGIN: '*',
      VOICE_MAX_PARTICIPANTS: 10,
      WEBRTC_STUN_URLS: 'stun:stun.l.google.com:19302',
      WEBRTC_TURN_URLS: 'turn:turn.example.com:3478',
      WEBRTC_TURN_USERNAME: 'voxa',
      WEBRTC_TURN_CREDENTIAL: 'secret',
    });

    const mockChannelAccess: ChannelAccessPort = {
      findChannelById: async (channelId) => {
        if (channelId === VOICE_CHANNEL_ID) {
          return {
            id: VOICE_CHANNEL_ID,
            groupId: GROUP_ID,
            name: 'Sala Geral',
            type: 'VOICE',
            maxParticipants: 10,
          };
        }
        if (channelId === TEXT_CHANNEL_ID) {
          return {
            id: TEXT_CHANNEL_ID,
            groupId: GROUP_ID,
            name: 'geral',
            type: 'TEXT',
            maxParticipants: null,
          };
        }
        return null;
      },
      assertChannelAccess: async (channelId, userId, expectedType) => {
        const ch = await mockChannelAccess.findChannelById(channelId);
        if (!ch) {
          throw new DomainError('CHANNEL_NOT_FOUND', 'Canal nao encontrado.');
        }
        if (!allowedMembers.has(userId)) {
          throw new DomainError('FORBIDDEN', 'Sem acesso ao grupo.');
        }
        if (expectedType && ch.type !== expectedType) {
          throw new DomainError('INVALID_CHANNEL_TYPE', 'Tipo de canal invalido.');
        }
        return ch;
      },
    };

    const mockMembership: GroupMembershipCheckerPort = {
      isMember: async (_g, userId) => allowedMembers.has(userId),
      getRole: async (_g, userId) => (allowedMembers.has(userId) ? 'MEMBER' : null),
      listUserGroupIds: async (userId) => (allowedMembers.has(userId) ? [GROUP_ID] : []),
    };

    @Global()
    @Module({
      providers: [
        { provide: CHANNEL_ACCESS_PORT, useValue: mockChannelAccess },
        { provide: GROUP_MEMBERSHIP_CHECKER_PORT, useValue: mockMembership },
      ],
      exports: [CHANNEL_ACCESS_PORT, GROUP_MEMBERSHIP_CHECKER_PORT],
    })
    class MockCoreBridgeModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [
        DatabaseModule,
        AuthModule,
        RealtimeModule,
        MockCoreBridgeModule,
        VoiceModule,
      ],
    })
      .overrideProvider(ENV_CONFIG)
      .useValue(testEnv)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app, testEnv);
    await app.listen(0);

    const address = app.getHttpServer().address() as AddressInfo;
    wsUrl = `http://127.0.0.1:${address.port}`;
    baseUrl = `${wsUrl}/api/v1`;
  });

  afterAll(async () => {
    for (const s of openSockets) {
      s.disconnect();
    }
    if (app) {
      await app.close();
    }
  });

  it('serves ICE servers (STUN+TURN from env) and voice-state via REST', async () => {
    const client = await registerAndConnect(1);

    const iceRes = await fetch(`${baseUrl}/voice/ice-servers`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    expect(iceRes.status).toBe(200);
    const iceBody = (await iceRes.json()) as {
      iceServers: Array<{ urls: string[]; username?: string }>;
    };
    expect(iceBody.iceServers).toHaveLength(2);
    expect(iceBody.iceServers[1]?.username).toBe('voxa');

    const stateRes = await fetch(`${baseUrl}/channels/${VOICE_CHANNEL_ID}/voice-state`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    expect(stateRes.status).toBe(200);
    const stateBody = (await stateRes.json()) as {
      channelId: string;
      maxParticipants: number;
      participants: unknown[];
    };
    expect(stateBody.channelId).toBe(VOICE_CHANNEL_ID);
    expect(stateBody.maxParticipants).toBe(10);

    // TEXT channel rejected with 400 INVALID_CHANNEL_TYPE
    const badTypeRes = await fetch(`${baseUrl}/channels/${TEXT_CHANNEL_ID}/voice-state`, {
      headers: { Authorization: `Bearer ${client.token}` },
    });
    expect(badTypeRes.status).toBe(400);
  });

  it('enforces group auth, relays SDP offers, caps room at 10, locks 1 screen share and cleans up on abrupt disconnect', async () => {
    // Non-member blocked (VOZ-08)
    const outsider = await registerAndConnect(99, false);
    const outsiderAck = await emitAck<VoiceJoinAckData>(
      outsider.socket,
      VOICE_WS_EVENTS.JOIN,
      { channelId: VOICE_CHANNEL_ID },
    );
    expect(outsiderAck.ok).toBe(false);
    if (!outsiderAck.ok) {
      expect(outsiderAck.error.code).toBe('FORBIDDEN');
    }

    // 10 members join
    const members: Array<Awaited<ReturnType<typeof registerAndConnect>>> = [];
    for (let i = 10; i < 20; i++) {
      const m = await registerAndConnect(i, true);
      members.push(m);
    }

    const firstNine = members.slice(0, 9);
    for (const m of firstNine) {
      const ack = await emitAck<VoiceJoinAckData>(m.socket, VOICE_WS_EVENTS.JOIN, {
        channelId: VOICE_CHANNEL_ID,
      });
      expect(ack.ok).toBe(true);
    }

    // Race 10th and 11th member concurrently
    const eleventh = await registerAndConnect(20, true);
    const [raceA, raceB] = await Promise.all([
      emitAck<VoiceJoinAckData>(members[9]!.socket, VOICE_WS_EVENTS.JOIN, {
        channelId: VOICE_CHANNEL_ID,
      }),
      emitAck<VoiceJoinAckData>(eleventh.socket, VOICE_WS_EVENTS.JOIN, {
        channelId: VOICE_CHANNEL_ID,
      }),
    ]);

    const okCount = [raceA, raceB].filter((r) => r.ok).length;
    const fullErrors = [raceA, raceB].filter(
      (r) => !r.ok && r.error.code === 'VOICE_ROOM_FULL',
    );
    expect(okCount).toBe(1);
    expect(fullErrors).toHaveLength(1);

    // WebRTC offer relay between member[0] and member[1]
    const offerReceived = new Promise<VoiceSignalOfferEvent>((resolve) => {
      members[1]!.socket.once(VOICE_WS_EVENTS.SIGNAL_OFFER, (ev: VoiceSignalOfferEvent) =>
        resolve(ev),
      );
    });
    const relayAck = await emitAck(members[0]!.socket, VOICE_WS_EVENTS.SIGNAL_OFFER, {
      channelId: VOICE_CHANNEL_ID,
      targetUserId: members[1]!.user.id,
      sdp: { type: 'offer', sdp: 'v=0\r\n' },
      reason: 'initial',
    });
    expect(relayAck.ok).toBe(true);
    const forwarded = await offerReceived;
    expect(forwarded.fromUserId).toBe(members[0]!.user.id);

    // Screen share lock: 1st succeeds, 2nd fails with SCREEN_SHARE_ALREADY_ACTIVE
    const scr1 = await emitAck(members[0]!.socket, VOICE_WS_EVENTS.SCREEN_START, {
      channelId: VOICE_CHANNEL_ID,
    });
    expect(scr1.ok).toBe(true);

    const scr2 = await emitAck(members[1]!.socket, VOICE_WS_EVENTS.SCREEN_START, {
      channelId: VOICE_CHANNEL_ID,
    });
    expect(scr2.ok).toBe(false);
    if (!scr2.ok) {
      expect(scr2.error.code).toBe('SCREEN_SHARE_ALREADY_ACTIVE');
    }

    // Abrupt disconnect of member[0] frees BOTH seat AND screen share lock
    const screenStoppedPromise = new Promise<{ userId: string; reason: string }>((resolve) => {
      members[1]!.socket.once(VOICE_WS_EVENTS.SCREEN_STOPPED, resolve);
    });
    members[0]!.socket.disconnect();
    const stoppedEv = await screenStoppedPromise;
    expect(stoppedEv.userId).toBe(members[0]!.user.id);
    expect(stoppedEv.reason).toBe('disconnect');

    // Member[1] can now acquire screen share and the blocked 11th user can now join
    const scrRetry = await emitAck(members[1]!.socket, VOICE_WS_EVENTS.SCREEN_START, {
      channelId: VOICE_CHANNEL_ID,
    });
    expect(scrRetry.ok).toBe(true);

    const blockedMember = raceA.ok ? eleventh : members[9]!;
    const joinAfterFree = await emitAck<VoiceJoinAckData>(
      blockedMember.socket,
      VOICE_WS_EVENTS.JOIN,
      { channelId: VOICE_CHANNEL_ID },
    );
    expect(joinAfterFree.ok).toBe(true);
    if (joinAfterFree.ok) {
      expect(joinAfterFree.data.room.participants).toHaveLength(10);
      expect(joinAfterFree.data.room.activeScreenShareUserId).toBe(members[1]!.user.id);
    }
  });
});
