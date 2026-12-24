import 'reflect-metadata';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CONNECTION_WS_EVENTS,
  type AuthResponseDto,
  type ConnectionActionResponseDto,
  type ConnectionListResponseDto,
  type CursorPage,
  type DirectConversationResponseDto,
  type FollowUserResponseDto,
  type MeResponseDto,
  type PostDto,
  type PublicUserProfileResponseDto,
  type WsConnectionUpdatedEvent,
} from '@voxa/contracts';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { configureApp } from '../bootstrap';
import {
  ENV_CONFIG,
  loadEnvConfig,
  type EnvConfig,
} from '../shared/infrastructure/config/env.config';

describe('Wave 22A: Profiles with Bio, Hydrated Counters, Bilateral Connections & DM Request Gate', () => {
  let app: INestApplication;
  let originUrl: string;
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
  let tmpRoot: string;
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
    return (await res.json()) as AuthResponseDto;
  }

  function connectSocket(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const s = io(originUrl, { auth: { token }, transports: ['websocket'] });
      openSockets.push(s);
      s.once('connect', () => resolve(s));
      s.once('connect_error', reject);
    });
  }

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-wave22a-'));
    const env: EnvConfig = loadEnvConfig({
      PORT: 0,
      SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: 'test-invite-admin-secret-32-character-long',
      MEDIA_LOCAL_DIR: path.join(tmpRoot, 'uploads'),
      SOUNDPAD_LOCAL_DIR: path.join(tmpRoot, 'soundpad'),
      CONNECTION_DECLINE_COOLDOWN_MS: 86_400_000,
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ENV_CONFIG)
      .useValue(env)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app, env);
    await app.listen(0);
    const addr = app.getHttpServer().address() as AddressInfo;
    originUrl = `http://127.0.0.1:${addr.port}`;
    baseUrl = `${originUrl}/api/v1`;
  });

  afterAll(async () => {
    for (const s of openSockets) {
      s.disconnect();
    }
    await app?.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('hydrates bio & counters on auth/profile, serves public profile & user posts, emits connection:updated and enforces DM request gate', async () => {
    const alice = await registerUser('alice_22', 'Alice', 'alice22@voxa.dev');
    const bruno = await registerUser('bruno_22', 'Bruno', 'bruno22@voxa.dev');
    const carla = await registerUser('carla_22', 'Carla', 'carla22@voxa.dev');

    expect(alice.user.followersCount).toBe(0);
    expect(alice.user.followingCount).toBe(0);
    expect(alice.user.connectionsCount).toBe(0);

    // 1. Update bio via PATCH /users/me
    const patchRes = await fetch(`${baseUrl}/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ bio: 'Engenheira de software no Voxa' }),
    });
    expect(patchRes.status).toBe(200);
    const patchedMe = (await patchRes.json()) as MeResponseDto;
    expect(patchedMe.user.bio).toBe('Engenheira de software no Voxa');

    // 2. Follow returns actorFollowingCount and /auth/me hydrates real counts
    const followRes = await fetch(`${baseUrl}/users/${bruno.user.id}/follow`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    expect(followRes.status).toBe(200);
    const followBody = (await followRes.json()) as FollowUserResponseDto;
    expect(followBody.followersCount).toBe(1);
    expect(followBody.actorFollowingCount).toBe(1);

    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    expect(meRes.status).toBe(200);
    const meBody = (await meRes.json()) as MeResponseDto;
    expect(meBody.user.followingCount).toBe(1);
    expect(meBody.user.followersCount).toBe(0);
    expect(meBody.user.bio).toBe('Engenheira de software no Voxa');

    // 3. Public profile + user posts
    await fetch(`${baseUrl}/feed/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ content: 'Primeiro post da Alice no perfil' }),
    });

    const profileRes = await fetch(`${baseUrl}/users/profile/alice_22`, {
      headers: { Authorization: `Bearer ${bruno.accessToken}` },
    });
    expect(profileRes.status).toBe(200);
    const profileBody = (await profileRes.json()) as PublicUserProfileResponseDto;
    expect(profileBody.user.bio).toBe('Engenheira de software no Voxa');
    expect(profileBody.relationship.isFollowedBy).toBe(true);
    expect(profileBody.relationship.isFollowing).toBe(false);
    expect(profileBody.relationship.connectionStatus).toBe('NONE');

    const userPostsRes = await fetch(`${baseUrl}/feed/users/${alice.user.id}/posts`, {
      headers: { Authorization: `Bearer ${bruno.accessToken}` },
    });
    expect(userPostsRes.status).toBe(200);
    const userPosts = (await userPostsRes.json()) as CursorPage<PostDto>;
    expect(userPosts.items).toHaveLength(1);
    expect(userPosts.items[0]?.content).toBe('Primeiro post da Alice no perfil');

    // 4. DM Request Gate + WS connection:updated
    const sockAlice = await connectSocket(alice.accessToken);
    const sockBruno = await connectSocket(bruno.accessToken);

    const openDmRes = await fetch(`${baseUrl}/dms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ targetUserId: bruno.user.id }),
    });
    expect(openDmRes.status).toBe(200);
    const dmConv = ((await openDmRes.json()) as DirectConversationResponseDto).conversation;
    expect(dmConv.connectionStatus).toBe('NONE');
    expect(dmConv.canSendMessage).toBe(true);

    const brunoConnEvent = new Promise<WsConnectionUpdatedEvent>((resolve) => {
      sockBruno.once(CONNECTION_WS_EVENTS.UPDATED, (ev: WsConnectionUpdatedEvent) => resolve(ev));
    });

    // 1st DM allowed -> creates PENDING DM_REQUEST atomically
    const firstDm = await fetch(`${baseUrl}/dms/${dmConv.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ content: 'Oi Bruno! Podemos conversar?' }),
    });
    expect(firstDm.status).toBe(201);

    const wsEvent = await brunoConnEvent;
    expect(wsEvent.viewerStatus).toBe('PENDING_RECEIVED');
    expect(wsEvent.source).toBe('DM_REQUEST');

    // 2nd DM from Alice blocked (403 DM_REQUEST_PENDING_ACCEPTANCE)
    const secondDm = await fetch(`${baseUrl}/dms/${dmConv.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ content: 'Oi de novo?' }),
    });
    expect(secondDm.status).toBe(403);
    expect(((await secondDm.json()) as { error: { code: string } }).error.code).toBe(
      'DM_REQUEST_PENDING_ACCEPTANCE',
    );

    // Bruno also cannot reply before accepting
    const brunoReplyBeforeAccept = await fetch(`${baseUrl}/dms/${dmConv.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bruno.accessToken}`,
      },
      body: JSON.stringify({ content: 'Tentando responder sem aceitar' }),
    });
    expect(brunoReplyBeforeAccept.status).toBe(403);

    // Alice cannot DELETE DM_REQUEST to bypass (409 CONFLICT)
    const cancelBypass = await fetch(`${baseUrl}/connections/${wsEvent.connectionId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.accessToken}` },
    });
    expect(cancelBypass.status).toBe(409);

    // Bruno accepts -> emits connection:updated to Alice, unlocks DM and increments connectionsCount
    const aliceAcceptedEvent = new Promise<WsConnectionUpdatedEvent>((resolve) => {
      sockAlice.once(CONNECTION_WS_EVENTS.UPDATED, (ev: WsConnectionUpdatedEvent) => resolve(ev));
    });
    const acceptRes = await fetch(`${baseUrl}/connections/${wsEvent.connectionId}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bruno.accessToken}` },
    });
    expect(acceptRes.status).toBe(200);
    const acceptedBody = (await acceptRes.json()) as ConnectionActionResponseDto;
    expect(acceptedBody.connection.viewerStatus).toBe('CONNECTED');
    expect((await aliceAcceptedEvent).viewerStatus).toBe('CONNECTED');

    // Now both can chat freely
    const brunoReply = await fetch(`${baseUrl}/dms/${dmConv.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bruno.accessToken}`,
      },
      body: JSON.stringify({ content: 'Claro, pode falar!' }),
    });
    expect(brunoReply.status).toBe(201);

    const meAfterAccept = (await (
      await fetch(`${baseUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${alice.accessToken}` },
      })
    ).json()) as MeResponseDto;
    expect(meAfterAccept.user.connectionsCount).toBe(1);

    // 5. Decline flow with Carla -> blocks DM (403 DM_REQUEST_DECLINED) and enforces 24h cooldown (429)
    const openAC = (await (
      await fetch(`${baseUrl}/dms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${alice.accessToken}`,
        },
        body: JSON.stringify({ targetUserId: carla.user.id }),
      })
    ).json()) as DirectConversationResponseDto;
    expect(
      (
        await fetch(`${baseUrl}/dms/${openAC.conversation.id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${alice.accessToken}`,
          },
          body: JSON.stringify({ content: 'Oi Carla' }),
        })
      ).status,
    ).toBe(201);

    const carlaConns = (await (
      await fetch(`${baseUrl}/connections`, {
        headers: { Authorization: `Bearer ${carla.accessToken}` },
      })
    ).json()) as ConnectionListResponseDto;
    const reqFromAlice = carlaConns.incomingPending[0]!;

    const declineRes = await fetch(`${baseUrl}/connections/${reqFromAlice.id}/decline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${carla.accessToken}` },
    });
    expect(declineRes.status).toBe(200);

    const dmAfterDecline = await fetch(`${baseUrl}/dms/${openAC.conversation.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ content: 'Insistindo' }),
    });
    expect(dmAfterDecline.status).toBe(403);
    expect(((await dmAfterDecline.json()) as { error: { code: string } }).error.code).toBe(
      'DM_REQUEST_DECLINED',
    );

    const retryConn = await fetch(`${baseUrl}/connections/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({ targetUserId: carla.user.id }),
    });
    expect(retryConn.status).toBe(429);
    expect(((await retryConn.json()) as { error: { code: string } }).error.code).toBe(
      'CONNECTION_REQUEST_COOLDOWN',
    );
  });
});
