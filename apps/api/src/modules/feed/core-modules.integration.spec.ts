import 'reflect-metadata';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../bootstrap';
import {
  ENV_CONFIG,
  loadEnvConfig,
  type EnvConfig,
} from '../../shared/infrastructure/config/env.config';

interface RegisteredUser {
  id: string;
  username: string;
  token: string;
}

function countFilesRecursive(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      count += countFilesRecursive(full);
    } else if (entry.isFile()) {
      count += 1;
    }
  }
  return count;
}

function emitAck<T = unknown>(
  socket: Socket,
  event: string,
  payload: unknown,
): Promise<{ ok: true; data: T } | { ok: false; error: { code: string; message: string } }> {
  return new Promise((resolve, reject) => {
    socket.timeout(5000).emit(
      event,
      payload,
      (
        err: Error | null,
        res: { ok: true; data: T } | { ok: false; error: { code: string; message: string } },
      ) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(res);
      },
    );
  });
}

describe('Wave 2B Integration: Groups, Channels, Messaging, DMs, Media and Feed', () => {
  let app: INestApplication;
  let baseUrl: string;
  let wsUrl: string;
  let mediaTempDir: string;
  const inviteAdminSecret = 'test-invite-admin-secret-32-character-long';

  async function issueInviteCode(): Promise<string> {
    const response = await fetch(`${baseUrl}/auth/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-invite-admin-secret': inviteAdminSecret },
      body: JSON.stringify({ count: 1 }),
    });
    expect(response.status).toBe(201);
    return ((await response.json()) as { codes: string[] }).codes[0]!;
  }

  let userA: RegisteredUser;
  let userB: RegisteredUser;
  let userC: RegisteredUser;

  async function registerUser(
    username: string,
    displayName: string,
    email: string,
  ): Promise<RegisteredUser> {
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
    const body = (await res.json()) as {
      accessToken: string;
      user: { id: string; username: string };
    };
    return {
      id: body.user.id,
      username: body.user.username,
      token: body.accessToken,
    };
  }

  function connectSocket(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = io(wsUrl, {
        auth: { token },
        reconnection: false,
        transports: ['websocket'],
      });
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', (err) => reject(err));
    });
  }

  beforeAll(async () => {
    mediaTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-media-test-'));

    const testEnv: EnvConfig = loadEnvConfig({
      PORT: 0,
      SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: inviteAdminSecret,
      MEDIA_LOCAL_DIR: mediaTempDir,
      JWT_SECRET: 'test-jwt-secret-with-at-least-32-characters',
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

    userA = await registerUser('marina_a', 'Marina A', 'marina_a@voxa.dev');
    userB = await registerUser('lucas_b', 'Lucas B', 'lucas_b@voxa.dev');
    userC = await registerUser('camila_c', 'Camila C', 'camila_c@voxa.dev');
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    fs.rmSync(mediaTempDir, { recursive: true, force: true });
  });

  it('handles groups, default channels, invite codes, permissions, channel chat pagination and isolation', async () => {
    // 1. User A creates a group
    const createGroupRes = await fetch(`${baseUrl}/groups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({
        name: 'Turma Dev',
        description: 'Grupo oficial de testes',
      }),
    });
    expect(createGroupRes.status).toBe(201);
    const createdGroup = (await createGroupRes.json()) as {
      group: {
        id: string;
        inviteCode: string;
        myRole: string;
        channels: Array<{ id: string; name: string; type: string; maxParticipants: number | null }>;
      };
    };
    const groupId = createdGroup.group.id;
    const inviteCode = createdGroup.group.inviteCode;
    expect(createdGroup.group.myRole).toBe('OWNER');
    expect(createdGroup.group.channels).toHaveLength(2);
    const textChannel = createdGroup.group.channels.find((c) => c.type === 'TEXT')!;
    const voiceChannel = createdGroup.group.channels.find((c) => c.type === 'VOICE')!;
    expect(textChannel.name).toBe('geral');
    expect(voiceChannel.name).toBe('Sala Geral');
    expect(voiceChannel.maxParticipants).toBe(10);

    // 2. Non-member User C cannot read group or channels -> 403
    const cDetailsRes = await fetch(`${baseUrl}/groups/${groupId}`, {
      headers: { Authorization: `Bearer ${userC.token}` },
    });
    expect(cDetailsRes.status).toBe(403);

    // 3. Invalid invite code -> 404 INVALID_INVITE_CODE
    const badJoinRes = await fetch(`${baseUrl}/groups/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.token}`,
      },
      body: JSON.stringify({ inviteCode: 'INVALID99' }),
    });
    expect(badJoinRes.status).toBe(404);
    const badJoinBody = (await badJoinRes.json()) as { error: { code: string } };
    expect(badJoinBody.error.code).toBe('INVALID_INVITE_CODE');

    // 4. User B joins via invite code (and idempotently repeats)
    const joinRes1 = await fetch(`${baseUrl}/groups/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.token}`,
      },
      body: JSON.stringify({ inviteCode }),
    });
    expect(joinRes1.status).toBe(200);
    const joinBody1 = (await joinRes1.json()) as {
      group: { myRole: string; memberCount: number };
    };
    expect(joinBody1.group.myRole).toBe('MEMBER');
    expect(joinBody1.group.memberCount).toBe(2);

    const joinRes2 = await fetch(`${baseUrl}/groups/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.token}`,
      },
      body: JSON.stringify({ inviteCode }),
    });
    expect(joinRes2.status).toBe(200);
    const joinBody2 = (await joinRes2.json()) as { group: { memberCount: number } };
    expect(joinBody2.group.memberCount).toBe(2);

    // 5. Member B cannot create channel -> 403; Owner A creates VOICE channel
    const memberCreateCh = await fetch(`${baseUrl}/groups/${groupId}/channels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userB.token}`,
      },
      body: JSON.stringify({ name: 'proibido', type: 'TEXT' }),
    });
    expect(memberCreateCh.status).toBe(403);

    const ownerCreateVoice = await fetch(`${baseUrl}/groups/${groupId}/channels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ name: 'Squad Call', type: 'VOICE' }),
    });
    expect(ownerCreateVoice.status).toBe(201);
    const voiceCreated = (await ownerCreateVoice.json()) as {
      channel: { maxParticipants: number | null; activeVoiceCount: number };
    };
    expect(voiceCreated.channel.maxParticipants).toBe(10);
    expect(voiceCreated.channel.activeVoiceCount).toBe(0);

    // 6. Owner cannot leave group -> 400 OWNER_CANNOT_LEAVE
    const ownerLeave = await fetch(`${baseUrl}/groups/${groupId}/leave`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    expect(ownerLeave.status).toBe(400);
    const ownerLeaveBody = (await ownerLeave.json()) as { error: { code: string } };
    expect(ownerLeaveBody.error.code).toBe('OWNER_CANNOT_LEAVE');

    // 7. Connect sockets for A, B, C and test channel messaging + isolation
    const socketA = await connectSocket(userA.token);
    const socketB = await connectSocket(userB.token);
    const socketC = await connectSocket(userC.token);

    try {
      const subA = await emitAck(socketA, 'channel:subscribe', {
        channelId: textChannel.id,
      });
      const subB = await emitAck(socketB, 'channel:subscribe', {
        channelId: textChannel.id,
      });
      const subC = await emitAck(socketC, 'channel:subscribe', {
        channelId: textChannel.id,
      });
      expect(subA.ok).toBe(true);
      expect(subB.ok).toBe(true);
      expect(subC.ok).toBe(false);
      if (!subC.ok) {
        expect(subC.error.code).toBe('FORBIDDEN');
      }

      const cEvents: unknown[] = [];
      socketC.on('channel:message:new', (evt) => cEvents.push(evt));

      const bPromise = new Promise<{ message: { content: string } }>((resolve) => {
        socketB.once('channel:message:new', (evt) => resolve(evt));
      });

      const sendAck = await emitAck<{ message: { id: string; content: string } }>(
        socketA,
        'channel:message:send',
        {
          channelId: textChannel.id,
          content: 'Mensagem em tempo real!',
          clientTempId: 'tmp-1',
        },
      );
      expect(sendAck.ok).toBe(true);

      const receivedByB = await bPromise;
      expect(receivedByB.message.content).toBe('Mensagem em tempo real!');
      expect(cEvents).toHaveLength(0);

      // 8. Cursor pagination across 34 additional messages (35 total)
      for (let i = 1; i <= 34; i += 1) {
        const postMsg = await fetch(`${baseUrl}/channels/${textChannel.id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userA.token}`,
          },
          body: JSON.stringify({ content: `Msg #${i}` }),
        });
        expect(postMsg.status).toBe(201);
      }

      const page1Res = await fetch(
        `${baseUrl}/channels/${textChannel.id}/messages?limit=20`,
        { headers: { Authorization: `Bearer ${userB.token}` } },
      );
      expect(page1Res.status).toBe(200);
      const page1 = (await page1Res.json()) as {
        items: Array<{ id: string }>;
        nextCursor: string | null;
      };
      expect(page1.items).toHaveLength(20);
      expect(page1.nextCursor).toBeTruthy();

      const page2Res = await fetch(
        `${baseUrl}/channels/${textChannel.id}/messages?limit=20&cursor=${encodeURIComponent(page1.nextCursor!)}`,
        { headers: { Authorization: `Bearer ${userB.token}` } },
      );
      expect(page2Res.status).toBe(200);
      const page2 = (await page2Res.json()) as {
        items: Array<{ id: string }>;
        nextCursor: string | null;
      };
      expect(page2.items).toHaveLength(15);
      expect(page2.nextCursor).toBeNull();

      const allIds = new Set([
        ...page1.items.map((m) => m.id),
        ...page2.items.map((m) => m.id),
      ]);
      expect(allIds.size).toBe(35);

      // 9. Non-member User C cannot read channel messages -> 403
      const cMsgsRes = await fetch(
        `${baseUrl}/channels/${textChannel.id}/messages`,
        { headers: { Authorization: `Bearer ${userC.token}` } },
      );
      expect(cMsgsRes.status).toBe(403);
    } finally {
      socketA.disconnect();
      socketB.disconnect();
      socketC.disconnect();
    }
  });

  it('handles 1:1 DMs, blocks self-DM, blocks 3rd-party access (403) and orders conversations', async () => {
    // 1. Self DM -> 400 DM_SELF_NOT_ALLOWED
    const selfDmRes = await fetch(`${baseUrl}/dms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ targetUserId: userA.id }),
    });
    expect(selfDmRes.status).toBe(400);
    const selfDmBody = (await selfDmRes.json()) as { error: { code: string } };
    expect(selfDmBody.error.code).toBe('DM_SELF_NOT_ALLOWED');

    // 2. Open DM between A and B
    const openAB = await fetch(`${baseUrl}/dms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ targetUserId: userB.id }),
    });
    expect(openAB.status).toBe(200);
    const convAB = (await openAB.json()) as { conversation: { id: string } };

    // 3. Open DM between A and C
    const openAC = await fetch(`${baseUrl}/dms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ targetUserId: userC.id }),
    });
    expect(openAC.status).toBe(200);
    const convAC = (await openAC.json()) as { conversation: { id: string } };

    // 4. Third-party C blocked from reading or sending in A-B conversation
    const cReadAB = await fetch(`${baseUrl}/dms/${convAB.conversation.id}/messages`, {
      headers: { Authorization: `Bearer ${userC.token}` },
    });
    expect(cReadAB.status).toBe(403);

    const cWriteAB = await fetch(`${baseUrl}/dms/${convAB.conversation.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userC.token}`,
      },
      body: JSON.stringify({ content: 'Intruso' }),
    });
    expect(cWriteAB.status).toBe(403);

    // 5. Real-time DM delivery and conversation ordering
    const socketA = await connectSocket(userA.token);
    const socketB = await connectSocket(userB.token);
    const socketC = await connectSocket(userC.token);

    try {
      const cReceived: unknown[] = [];
      socketC.on('dm:message:new', (evt) => cReceived.push(evt));

      const bDmPromise = new Promise<{ message: { content: string } }>((resolve) => {
        socketB.once('dm:message:new', (evt) => resolve(evt));
      });

      const dmAck = await emitAck(socketA, 'dm:message:send', {
        conversationId: convAB.conversation.id,
        content: 'Oi Lucas, tudo certo?',
      });
      expect(dmAck.ok).toBe(true);

      const delivered = await bDmPromise;
      expect(delivered.message.content).toBe('Oi Lucas, tudo certo?');
      expect(cReceived).toHaveLength(0);

      // C tries WS dm:message:send on A-B -> FORBIDDEN
      const cWsAck = await emitAck(socketC, 'dm:message:send', {
        conversationId: convAB.conversation.id,
        content: 'Tentando invadir',
      });
      expect(cWsAck.ok).toBe(false);
      if (!cWsAck.ok) {
        expect(cWsAck.error.code).toBe('FORBIDDEN');
      }

      // A sends message to C, then A sends newer message to B -> B must appear first in GET /dms
      await fetch(`${baseUrl}/dms/${convAC.conversation.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({ content: 'Oi Camila' }),
      });

      await new Promise((r) => setTimeout(r, 15));

      // Before B accepts the DM request, a 2nd DM from A is blocked with 403 DM_REQUEST_PENDING_ACCEPTANCE
      const blockedSecondDm = await fetch(`${baseUrl}/dms/${convAB.conversation.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({ content: 'Segunda mensagem antes do aceite' }),
      });
      expect(blockedSecondDm.status).toBe(403);
      expect(((await blockedSecondDm.json()) as { error: { code: string } }).error.code).toBe(
        'DM_REQUEST_PENDING_ACCEPTANCE',
      );

      // B accepts incoming connection request -> unlocks DM in both directions
      const connListRes = await fetch(`${baseUrl}/connections`, {
        headers: { Authorization: `Bearer ${userB.token}` },
      });
      expect(connListRes.status).toBe(200);
      const connList = (await connListRes.json()) as {
        incomingPending: Array<{ id: string }>;
      };
      const pendingId = connList.incomingPending[0]?.id;
      expect(pendingId).toBeTruthy();

      const acceptRes = await fetch(`${baseUrl}/connections/${pendingId}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userB.token}` },
      });
      expect(acceptRes.status).toBe(200);

      const secondDmAfterAccept = await fetch(
        `${baseUrl}/dms/${convAB.conversation.id}/messages`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${userA.token}`,
          },
          body: JSON.stringify({ content: 'Mensagem mais recente para B' }),
        },
      );
      expect(secondDmAfterAccept.status).toBe(201);

      const listDmsRes = await fetch(`${baseUrl}/dms`, {
        headers: { Authorization: `Bearer ${userA.token}` },
      });
      expect(listDmsRes.status).toBe(200);
      const listDms = (await listDmsRes.json()) as {
        items: Array<{ id: string; lastMessage: { content: string } | null }>;
      };
      expect(listDms.items[0]?.id).toBe(convAB.conversation.id);
      expect(listDms.items[0]?.lastMessage?.content).toBe(
        'Mensagem mais recente para B',
      );
    } finally {
      socketA.disconnect();
      socketB.disconnect();
      socketC.disconnect();
    }
  });

  it('validates media upload magic bytes/size, creates/deletes feed posts, ensures idempotent concurrent likes and has no comments', async () => {
    const filesBefore = countFilesRecursive(mediaTempDir);

    // 1. Spoofed .exe renamed to .jpg -> 415 MEDIA_UNSUPPORTED_TYPE, 0 orphan files
    const spoofForm = new FormData();
    spoofForm.append(
      'file',
      new Blob([Buffer.from('MZ fake-exe-payload')], { type: 'image/jpeg' }),
      'malware.jpg',
    );
    const spoofRes = await fetch(`${baseUrl}/media/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.token}` },
      body: spoofForm,
    });
    expect(spoofRes.status).toBe(415);
    expect(((await spoofRes.json()) as { error: { code: string } }).error.code).toBe(
      'MEDIA_UNSUPPORTED_TYPE',
    );
    expect(countFilesRecursive(mediaTempDir)).toBe(filesBefore);

    // 2. 0-byte upload -> 400, 0 orphan files
    const emptyForm = new FormData();
    emptyForm.append(
      'file',
      new Blob([Buffer.alloc(0)], { type: 'image/png' }),
      'empty.png',
    );
    const emptyUploadRes = await fetch(`${baseUrl}/media/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.token}` },
      body: emptyForm,
    });
    expect(emptyUploadRes.status).toBe(400);
    expect(countFilesRecursive(mediaTempDir)).toBe(filesBefore);

    // 3. > 5 MB upload -> 413 MEDIA_TOO_LARGE, 0 orphan files
    const bigBuf = Buffer.alloc(5 * 1024 * 1024 + 10);
    bigBuf[0] = 0xff;
    bigBuf[1] = 0xd8;
    bigBuf[2] = 0xff;
    const bigForm = new FormData();
    bigForm.append('file', new Blob([bigBuf], { type: 'image/jpeg' }), 'huge.jpg');
    const bigRes = await fetch(`${baseUrl}/media/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.token}` },
      body: bigForm,
    });
    expect(bigRes.status).toBe(413);
    expect(((await bigRes.json()) as { error: { code: string } }).error.code).toBe(
      'MEDIA_TOO_LARGE',
    );
    expect(countFilesRecursive(mediaTempDir)).toBe(filesBefore);

    // 4. Valid PNG upload + GET /api/v1/media/*key headers
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const validForm = new FormData();
    validForm.append('file', new Blob([validPng], { type: 'image/png' }), 'photo.png');
    const uploadRes = await fetch(`${baseUrl}/media/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userA.token}` },
      body: validForm,
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as {
      mediaKey: string;
      url: string;
      mimeType: string;
      sizeBytes: number;
    };
    expect(uploaded.mimeType).toBe('image/png');
    expect(countFilesRecursive(mediaTempDir)).toBe(filesBefore + 1);

    // SEC-02: Unauthenticated raw media access is rejected (401), signed URL succeeds (200)
    const rawServeRes = await fetch(`${baseUrl}/media/${uploaded.mediaKey}`);
    expect(rawServeRes.status).toBe(401);

    const originUrl = baseUrl.replace(/\/api\/v1$/, '');
    const serveRes = await fetch(`${originUrl}${uploaded.url}`);
    expect(serveRes.status).toBe(200);
    expect(serveRes.headers.get('content-type')).toBe('image/png');
    expect(serveRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(serveRes.headers.get('cache-control')).toContain('private');

    // 5. Empty post rejected -> 400 EMPTY_POST
    const emptyPostRes = await fetch(`${baseUrl}/feed/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ content: '   ' }),
    });
    expect(emptyPostRes.status).toBe(400);
    expect(((await emptyPostRes.json()) as { error: { code: string } }).error.code).toBe(
      'EMPTY_POST',
    );

    // 6. Create valid post with text + uploaded image
    const createPostRes = await fetch(`${baseUrl}/feed/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({
        content: 'Lancando o feed do Voxa!',
        mediaKey: uploaded.mediaKey,
      }),
    });
    expect(createPostRes.status).toBe(201);
    const createdPost = (await createPostRes.json()) as {
      post: Record<string, unknown> & { id: string; likesCount: number; imageUrl: string | null };
    };
    expect(createdPost.post.likesCount).toBe(0);
    expect(createdPost.post.imageUrl).toBeTruthy();
    expect(createdPost.post.commentsCount).toBe(0);

    // 7. Concurrent likes by User B -> likesCount stays 1
    const likeRequests = Array.from({ length: 4 }, () =>
      fetch(`${baseUrl}/feed/posts/${createdPost.post.id}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userB.token}` },
      }),
    );
    const likeResponses = await Promise.all(likeRequests);
    for (const res of likeResponses) {
      expect(res.status).toBe(200);
    }

    const feedAfterLike = await fetch(`${baseUrl}/feed/posts?scope=explore`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    const feedJson = (await feedAfterLike.json()) as {
      items: Array<{ id: string; likesCount: number; likedByMe: boolean }>;
    };
    const foundPost = feedJson.items.find((p) => p.id === createdPost.post.id)!;
    expect(foundPost.likesCount).toBe(1);
    expect(foundPost.likedByMe).toBe(true);

    // 8. Repeated unlikes -> stays 0, never negative
    const unlike1 = await fetch(`${baseUrl}/feed/posts/${createdPost.post.id}/like`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect(unlike1.status).toBe(200);
    expect(((await unlike1.json()) as { likesCount: number }).likesCount).toBe(0);

    const unlike2 = await fetch(`${baseUrl}/feed/posts/${createdPost.post.id}/like`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect(unlike2.status).toBe(200);
    expect(((await unlike2.json()) as { likesCount: number }).likesCount).toBe(0);

    // 9. Comments route returns 200 with empty list on new post (Feed Social Onda 20A)
    const commentsRouteRes = await fetch(
      `${baseUrl}/feed/posts/${createdPost.post.id}/comments`,
      { headers: { Authorization: `Bearer ${userA.token}` } },
    );
    expect(commentsRouteRes.status).toBe(200);

    // 10. Non-author cannot delete post -> 403; Author deletes -> 204 & file removed
    const nonAuthorDel = await fetch(`${baseUrl}/feed/posts/${createdPost.post.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect(nonAuthorDel.status).toBe(403);

    const authorDel = await fetch(`${baseUrl}/feed/posts/${createdPost.post.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    expect(authorDel.status).toBe(204);
    expect(countFilesRecursive(mediaTempDir)).toBe(filesBefore);

    const mediaAfterDel = await fetch(`${originUrl}${uploaded.url}`);
    expect(mediaAfterDel.status).toBe(404);
  });
});
