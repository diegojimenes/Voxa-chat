import 'reflect-metadata';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  MESSAGING_WS_EVENTS,
  type WsChannelMessageNotifyEvent,
} from '@voxa/contracts';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../bootstrap';
import {
  ENV_CONFIG,
  loadEnvConfig,
  type EnvConfig,
} from '../../shared/infrastructure/config/env.config';

describe('Channel Message Group Notifications (REST + Socket.IO Integration)', () => {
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
  const openSockets: Socket[] = [];

  async function registerUser(username: string, displayName: string, email: string) {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: await issueInviteCode(),
        username,
        displayName,
        email,
        password: 'Password123',
      }),
    });
    expect(res.status).toBe(201);
    return (await res.json()) as {
      accessToken: string;
      user: { id: string; username: string };
    };
  }

  function connectSocket(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const s = io(wsUrl, {
        auth: { token },
        reconnection: false,
        transports: ['websocket'],
      });
      openSockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', (err) => reject(err));
    });
  }

  beforeAll(async () => {
    const testEnv: EnvConfig = loadEnvConfig({
      PORT: 0,
      SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: 'test-invite-admin-secret-32-character-long',
      JWT_SECRET: 'channel-notify-test-secret-with-32-chars',
      CORS_ORIGIN: '*',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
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

  it('delivers channel:message:notify to group member WITHOUT channel:subscribe and isolates non-members', async () => {
    const userA = await registerUser('notify_a', 'Marina A', 'notify_a@voxa.dev');
    const userB = await registerUser('notify_b', 'Lucas B', 'notify_b@voxa.dev');
    const outsiderC = await registerUser('notify_c', 'Camila C', 'notify_c@voxa.dev');

    // A creates group
    const groupRes = await fetch(`${baseUrl}/groups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.accessToken}`,
      },
      body: JSON.stringify({ name: 'Squad Notificacoes' }),
    });
    expect(groupRes.status).toBe(201);
    const { group } = (await groupRes.json()) as {
      group: {
        id: string;
        inviteCode: string;
        channels: Array<{ id: string; name: string; type: string }>;
      };
    };
    const textChannel = group.channels.find((c) => c.type === 'TEXT')!;

    // B joins group
    const joinRes = await fetch(`${baseUrl}/groups/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.accessToken}`,
      },
      body: JSON.stringify({ inviteCode: group.inviteCode }),
    });
    expect(joinRes.status).toBe(200);

    // B and C connect via Socket.IO; neither emits channel:subscribe!
    const socketB = await connectSocket(userB.accessToken);
    const socketC = await connectSocket(outsiderC.accessToken);

    // Give onConnect group room joins a brief moment to complete
    await new Promise((r) => setTimeout(r, 80));

    let outsiderReceived = false;
    socketC.on(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION, () => {
      outsiderReceived = true;
    });

    const memberNotifyPromise = new Promise<WsChannelMessageNotifyEvent>((resolve) => {
      socketB.once(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION, resolve);
    });

    // A sends message in the text channel
    const msgRes = await fetch(`${baseUrl}/channels/${textChannel.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.accessToken}`,
      },
      body: JSON.stringify({ content: 'Oi sem estar inscrito no canal!' }),
    });
    expect(msgRes.status).toBe(201);

    const notifyEvent = await memberNotifyPromise;
    expect(notifyEvent.groupId).toBe(group.id);
    expect(notifyEvent.channelId).toBe(textChannel.id);
    expect(notifyEvent.channelName).toBe(textChannel.name);
    expect(notifyEvent.message.content).toBe('Oi sem estar inscrito no canal!');
    expect(notifyEvent.message.author.id).toBe(userA.user.id);

    // Ensure outsider did NOT receive anything
    await new Promise((r) => setTimeout(r, 120));
    expect(outsiderReceived).toBe(false);
  });
});
