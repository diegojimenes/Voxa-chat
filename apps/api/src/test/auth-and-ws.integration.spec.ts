import 'reflect-metadata';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { configureApp } from '../bootstrap';
import {
  ENV_CONFIG,
  loadEnvConfig,
  type EnvConfig,
} from '../shared/infrastructure/config/env.config';

describe('Wave 2A Integration: Health, Auth REST and Authenticated Socket.IO', () => {
  let app: INestApplication;
  let baseUrl: string;
  let wsUrl: string;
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

  beforeAll(async () => {
    const testEnv: EnvConfig = loadEnvConfig({
      PORT: 0,
      SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: inviteAdminSecret,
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
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns 200 OK with status, ISO timestamp, uptimeSec and db ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      timestamp: string;
      uptimeSec: number;
      db: string;
    };
    expect(body.status).toBe('ok');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    expect(typeof body.uptimeSec).toBe('number');
    expect(Number.isInteger(body.uptimeSec)).toBe(true);
    expect(body.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(body.db).toBe('ok');
  });

  it('creates invite codes only with the server secret and allows each code once', async () => {
    const denied = await fetch(`${baseUrl}/auth/invitations`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ count: 1 }),
    });
    expect(denied.status).toBe(401);

    const inviteCode = await issueInviteCode();
    const first = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteCode, username: 'invite_once', displayName: 'Invite Once', email: 'invite-once@voxa.dev', password: 'Password123' }),
    });
    expect(first.status).toBe(201);
    const reused = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteCode, username: 'invite_twice', displayName: 'Invite Twice', email: 'invite-twice@voxa.dev', password: 'Password123' }),
    });
    expect(reused.status).toBe(404);
    expect((await reused.json()).error.code).toBe('INVALID_INVITE_CODE');
  });

  it('registers, prevents duplicates, logs in, reads/updates profile and searches users', async () => {
    // 1. Register user A
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: await issueInviteCode(),
        username: 'Marina_Org',
        displayName: 'Marina',
        email: 'Marina@Voxa.dev',
        password: 'Password123',
      }),
    });
    expect(regA.status).toBe(201);
    const regABody = (await regA.json()) as {
      accessToken: string;
      user: { id: string; username: string; displayName: string; email: string };
    };
    expect(regABody.accessToken).toBeTruthy();
    expect(regABody.user.username).toBe('marina_org');
    expect('passwordHash' in regABody.user).toBe(false);

    // 2. Duplicate username (case-insensitive) -> 409 USERNAME_TAKEN
    const dupUser = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: await issueInviteCode(),
        username: 'MARINA_ORG',
        displayName: 'Outra',
        email: 'outra@voxa.dev',
        password: 'Password123',
      }),
    });
    expect(dupUser.status).toBe(409);
    const dupBody = (await dupUser.json()) as { error: { code: string } };
    expect(dupBody.error.code).toBe('USERNAME_TAKEN');

    // 3. Invalid credentials -> 401 INVALID_CREDENTIALS
    const badLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'marina_org',
        password: 'WrongPassword',
      }),
    });
    expect(badLogin.status).toBe(401);
    const badLoginBody = (await badLogin.json()) as { error: { code: string } };
    expect(badLoginBody.error.code).toBe('INVALID_CREDENTIALS');

    // 4. Protected route without token -> 401
    const noTokenMe = await fetch(`${baseUrl}/auth/me`);
    expect(noTokenMe.status).toBe(401);

    // 5. Login valid & PATCH /auth/me
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'marina@voxa.dev',
        password: 'Password123',
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as { accessToken: string };

    const patchRes = await fetch(`${baseUrl}/auth/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${loginBody.accessToken}`,
      },
      body: JSON.stringify({
        displayName: 'Marina Atualizada',
        avatarUrl: 'https://example.com/marina.webp',
      }),
    });
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as {
      user: { displayName: string; avatarUrl: string | null };
    };
    expect(patchBody.user.displayName).toBe('Marina Atualizada');
    expect(patchBody.user.avatarUrl).toBe('https://example.com/marina.webp');

    // 6. Register user B and search from user A
    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: await issueInviteCode(),
        username: 'lucas_voz',
        displayName: 'Lucas Voz',
        email: 'lucas@voxa.dev',
        password: 'Password123',
      }),
    });
    expect(regB.status).toBe(201);

    const searchRes = await fetch(`${baseUrl}/users/search?q=luc&limit=10`, {
      headers: { Authorization: `Bearer ${loginBody.accessToken}` },
    });
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      items: Array<{ username: string; online: boolean }>;
    };
    expect(searchBody.items.map((u) => u.username)).toEqual(['lucas_voz']);
  });

  it('rejects unauthenticated WS handshake and tracks online/offline presence on valid JWT', async () => {
    // 1. Reject missing token
    const unauthError = await new Promise<string>((resolve, reject) => {
      const s = io(wsUrl, { reconnection: false, transports: ['websocket'] });
      s.on('connect', () => {
        s.disconnect();
        reject(new Error('Expected unauthorized socket to fail'));
      });
      s.on('connect_error', (err) => {
        s.disconnect();
        resolve(err.message);
      });
    });
    expect(unauthError).toBe('UNAUTHORIZED');

    // 2. Register user and connect with valid JWT
    const reg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: await issueInviteCode(),
        username: 'ws_tester',
        displayName: 'WS Tester',
        email: 'ws@voxa.dev',
        password: 'Password123',
      }),
    });
    const { accessToken } = (await reg.json()) as { accessToken: string };

    const socket = await new Promise<Socket>((resolve, reject) => {
      const s = io(wsUrl, {
        auth: { token: accessToken },
        reconnection: false,
        transports: ['websocket'],
      });
      s.on('connect', () => resolve(s));
      s.on('connect_error', (err) => reject(err));
    });

    // User should now be online
    const meOnlineRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const meOnline = (await meOnlineRes.json()) as { user: { online: boolean } };
    expect(meOnline.user.online).toBe(true);

    // Logout should return 204 and disconnect active socket
    const disconnectedPromise = new Promise<void>((resolve) => {
      socket.on('disconnect', () => resolve());
    });
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(logoutRes.status).toBe(204);
    await disconnectedPromise;

    // Small tick for disconnect handler to update PresenceStore
    await new Promise((r) => setTimeout(r, 50));

    // SEC-07: Revoked token must no longer be accepted after logout
    const revokedMeRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(revokedMeRes.status).toBe(401);

    // Re-login to verify user presence is offline after disconnect
    const reloginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        identifier: 'ws_tester',
        password: 'Password123',
      }),
    });
    expect(reloginRes.status).toBe(200);
    const reloginBody = (await reloginRes.json()) as {
      accessToken: string;
      user: { online: boolean };
    };
    expect(reloginBody.user.online).toBe(false);
  });
});
