import 'reflect-metadata';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  SOUNDPAD_MAX_SIZE_BYTES,
  SOUNDPAD_WS_EVENTS,
  VOICE_WS_EVENTS,
  type CreateSoundpadSoundResponseDto,
  type SoundpadListResponseDto,
  type SoundpadPlayAckData,
  type SoundpadPlayedEvent,
  type WsAck,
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
import { MigrationRunner } from '../shared/infrastructure/database/sqlite/migration.runner';
import { SqliteClient } from '../shared/infrastructure/database/sqlite/sqlite.client';

function makeWav(durationMs: number, sampleRate = 8000): Buffer {
  const numSamples = Math.round((sampleRate * durationMs) / 1000);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

describe('Soundpad Migration 001 -> 002 -> 003 (Retrocompatibility)', () => {
  it('upgrades populated 001 -> 002 -> 003 preserving 100% of existing data with clean foreign_key_check', () => {
    const env = loadEnvConfig({ SQLITE_PATH: ':memory:' });
    const sqlite = new SqliteClient(env);
    try {
      const migrationsDir = path.resolve(
        __dirname,
        '../shared/infrastructure/database/sqlite/migrations',
      );
      const sql001 = fs.readFileSync(path.join(migrationsDir, '001_initial_schema.sql'), 'utf8');
      const sql002 = fs.readFileSync(
        path.join(migrationsDir, '002_chat_media_and_stickers.sql'),
        'utf8',
      );

      sqlite.exec(`
        CREATE TABLE IF NOT EXISTS _migrations (
          name TEXT PRIMARY KEY,
          applied_at TEXT NOT NULL
        );
      `);
      sqlite.exec(sql001);
      sqlite
        .prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)')
        .run('001_initial_schema.sql', '2026-12-20T00:00:00.000Z');
      sqlite.exec(sql002);
      sqlite
        .prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)')
        .run('002_chat_media_and_stickers.sql', '2026-12-23T00:00:00.000Z');

      const now = '2026-12-23T12:00:00.000Z';
      const u1 = '11111111-1111-4111-8111-111111111111';
      const g1 = '22222222-2222-4222-8222-222222222222';
      sqlite
        .prepare(
          `INSERT INTO users (id, username, display_name, email, password_hash, avatar_url, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .run(u1, 'diego', 'Diego', 'diego@voxa.dev', 'hash1', now, now);
      sqlite
        .prepare(
          `INSERT INTO groups (id, name, description, invite_code, owner_id, created_at, updated_at)
           VALUES (?, ?, NULL, ?, ?, ?, ?)`,
        )
        .run(g1, 'Voxa', 'CODE1234', u1, now, now);

      const runner = new MigrationRunner(sqlite);
      runner.run();

      const applied = sqlite
        .prepare('SELECT name FROM _migrations ORDER BY name ASC')
        .all() as Array<{ name: string }>;
      expect(applied.map((r) => r.name)).toContain('003_soundpad.sql');

      const userRow = sqlite
        .prepare('SELECT id, username FROM users WHERE id = ?')
        .get(u1) as { id: string; username: string } | undefined;
      expect(userRow).toEqual({ id: u1, username: 'diego' });

      const fkCheck = sqlite.prepare('PRAGMA foreign_key_check').all();
      expect(fkCheck).toEqual([]);
    } finally {
      sqlite.onModuleDestroy();
    }
  });
});

describe('Voxa Soundpad (REST + Socket.IO + Voice Lifecycle Integration)', () => {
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
    return (await res.json()) as {
      accessToken: string;
      user: { id: string; username: string };
    };
  }

  function connectSocket(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const s = io(originUrl, {
        auth: { token },
        transports: ['websocket'],
      });
      openSockets.push(s);
      s.once('connect', () => resolve(s));
      s.once('connect_error', reject);
    });
  }

  function emitWithAck<T>(socket: Socket, event: string, payload: unknown): Promise<WsAck<T>> {
    return new Promise((resolve) => {
      socket.emit(event, payload, (ack: WsAck<T>) => resolve(ack));
    });
  }

  async function uploadSound(
    token: string,
    buffer: Buffer,
    label: string,
    emoji = '🔥',
    filename = 'effect.wav',
    mime = 'audio/wav',
  ): Promise<Response> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mime }), filename);
    form.append('label', label);
    form.append('emoji', emoji);
    return fetch(`${baseUrl}/soundpad/sounds`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
  }

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-soundpad-int-'));
    const env: EnvConfig = loadEnvConfig({
      PORT: 0,
      SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: 'test-invite-admin-secret-32-character-long',
      MEDIA_LOCAL_DIR: path.join(tmpRoot, 'uploads'),
      SOUNDPAD_LOCAL_DIR: path.join(tmpRoot, 'soundpad'),
      SOUNDPAD_COOLDOWN_MS: 1800,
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

  it('serves 6 official sounds, enforces upload validation, private HMAC streaming with Range 206, WS room broadcast, cooldown, delete and room cleanup', async () => {
    const userA = await registerUser('diego_sp', 'Diego', 'diego.sp@voxa.dev');
    const userB = await registerUser('marina_sp', 'Marina', 'marina.sp@voxa.dev');

    // 1. Official pack seeded (6 sounds)
    const listRes = await fetch(`${baseUrl}/soundpad/sounds`, {
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as SoundpadListResponseDto;
    expect(listBody.officialCount).toBe(6);
    expect(listBody.personalCount).toBe(0);
    expect(listBody.items).toHaveLength(6);
    const airhorn = listBody.items.find((i) => i.label === 'Airhorn');
    expect(airhorn?.audioUrl).toBe('/api/v1/soundpad/assets/voxa-airhorn.wav');

    // 2. Official asset streaming (200, 206, 416, path traversal blocked)
    const assetFull = await fetch(`${originUrl}${airhorn!.audioUrl}`);
    expect(assetFull.status).toBe(200);
    expect(assetFull.headers.get('x-content-type-options')).toBe('nosniff');
    expect(assetFull.headers.get('accept-ranges')).toBe('bytes');
    const assetBytes = (await assetFull.arrayBuffer()).byteLength;
    expect(assetBytes).toBeGreaterThan(1000);

    const assetPartial = await fetch(`${originUrl}${airhorn!.audioUrl}`, {
      headers: { Range: 'bytes=0-99' },
    });
    expect(assetPartial.status).toBe(206);
    expect(assetPartial.headers.get('content-range')).toBe(`bytes 0-99/${assetBytes}`);
    expect((await assetPartial.arrayBuffer()).byteLength).toBe(100);

    const assetBadRange = await fetch(`${originUrl}${airhorn!.audioUrl}`, {
      headers: { Range: `bytes=${assetBytes + 50}-` },
    });
    expect(assetBadRange.status).toBe(416);

    const traversal = await fetch(`${baseUrl}/soundpad/assets/..%2Fpackage.json`);
    expect(traversal.status).toBe(404);

    // 3. Upload validation: spoofing, >10s, >2MB, valid
    const spoofRes = await uploadSound(
      userA.accessToken,
      Buffer.from('not really audio'),
      'Fake',
    );
    expect(spoofRes.status).toBe(415);

    const longRes = await uploadSound(userA.accessToken, makeWav(11_000), 'Muito Longo');
    expect(longRes.status).toBe(422);
    expect((await longRes.json() as { error: { code: string } }).error.code).toBe(
      'SOUNDPAD_AUDIO_TOO_LONG',
    );

    const bigRes = await uploadSound(
      userA.accessToken,
      Buffer.alloc(SOUNDPAD_MAX_SIZE_BYTES + 128),
      'Gigante',
    );
    expect(bigRes.status).toBe(413);
    expect((await bigRes.json() as { error: { code: string } }).error.code).toBe(
      'SOUNDPAD_AUDIO_TOO_LARGE',
    );

    const validWav = makeWav(1200);
    const createdRes = await uploadSound(userA.accessToken, validWav, 'Grito GG', '🔥');
    expect(createdRes.status).toBe(201);
    const createdBody = (await createdRes.json()) as CreateSoundpadSoundResponseDto;
    const personalSound = createdBody.sound;
    expect(personalSound.isOfficial).toBe(false);
    expect(personalSound.ownerId).toBe(userA.user.id);
    expect(personalSound.audioUrl).toContain(
      `/api/v1/soundpad/sounds/${personalSound.id}/audio?token=`,
    );

    // 4. Private audio access: owner token 200 & 206, invalid token 401, Bearer owner 200, Bearer other 403
    const ownerAudio = await fetch(`${originUrl}${personalSound.audioUrl}`, {
      headers: { Range: 'bytes=0-199' },
    });
    expect(ownerAudio.status).toBe(206);
    expect(ownerAudio.headers.get('cache-control')).toBe('private, no-store');
    expect(ownerAudio.headers.get('x-content-type-options')).toBe('nosniff');
    expect((await ownerAudio.arrayBuffer()).byteLength).toBe(200);

    const invalidTokenRes = await fetch(
      `${baseUrl}/soundpad/sounds/${personalSound.id}/audio?token=tampered`,
    );
    expect(invalidTokenRes.status).toBe(401);

    const bearerOwner = await fetch(`${baseUrl}/soundpad/sounds/${personalSound.id}/audio`, {
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(bearerOwner.status).toBe(200);

    const bearerOther = await fetch(`${baseUrl}/soundpad/sounds/${personalSound.id}/audio`, {
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });
    expect(bearerOther.status).toBe(403);

    // 5. Create group + voice channel, join both users via WS
    const groupRes = await fetch(`${baseUrl}/groups`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Squad Soundpad' }),
    });
    expect(groupRes.status).toBe(201);
    const groupBody = (await groupRes.json()) as {
      group: { id: string; inviteCode: string; channels: Array<{ id: string; type: string }> };
    };
    const voiceChannel = groupBody.group.channels.find((c) => c.type === 'VOICE');
    expect(voiceChannel).toBeTruthy();

    const joinGroupRes = await fetch(`${baseUrl}/groups/join`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userB.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inviteCode: groupBody.group.inviteCode }),
    });
    expect(joinGroupRes.status).toBe(200);

    const sockA = await connectSocket(userA.accessToken);
    const sockB = await connectSocket(userB.accessToken);

    // Play before joining voice -> FORBIDDEN
    const notInRoomAck = await emitWithAck<SoundpadPlayAckData>(sockA, SOUNDPAD_WS_EVENTS.PLAY, {
      channelId: voiceChannel!.id,
      soundId: personalSound.id,
    });
    expect(notInRoomAck.ok).toBe(false);
    if (!notInRoomAck.ok) {
      expect(notInRoomAck.error.code).toBe('FORBIDDEN');
    }

    // Both join voice channel
    const joinA = await emitWithAck(sockA, VOICE_WS_EVENTS.JOIN, {
      channelId: voiceChannel!.id,
      muted: false,
    });
    expect(joinA.ok).toBe(true);
    const joinB = await emitWithAck(sockB, VOICE_WS_EVENTS.JOIN, {
      channelId: voiceChannel!.id,
      muted: false,
    });
    expect(joinB.ok).toBe(true);

    // Member A plays personal sound -> Member B receives soundpad:played with room token and can fetch audio
    const playedByB = new Promise<SoundpadPlayedEvent>((resolve) => {
      sockB.once(SOUNDPAD_WS_EVENTS.PLAYED, (ev: SoundpadPlayedEvent) => resolve(ev));
    });
    const playAck = await emitWithAck<SoundpadPlayAckData>(sockA, SOUNDPAD_WS_EVENTS.PLAY, {
      channelId: voiceChannel!.id,
      soundId: personalSound.id,
    });
    expect(playAck.ok).toBe(true);

    const eventB = await playedByB;
    expect(eventB.sound.id).toBe(personalSound.id);
    expect(eventB.triggeredBy.displayName).toBe('Diego');

    const streamedByB = await fetch(`${originUrl}${eventB.sound.audioUrl}`);
    expect(streamedByB.status).toBe(200);
    expect((await streamedByB.arrayBuffer()).byteLength).toBe(validWav.length);

    // Cooldown enforced on immediate second play
    const cooldownAck = await emitWithAck<SoundpadPlayAckData>(sockA, SOUNDPAD_WS_EVENTS.PLAY, {
      channelId: voiceChannel!.id,
      soundId: airhorn!.id,
    });
    expect(cooldownAck.ok).toBe(false);
    if (!cooldownAck.ok) {
      expect(cooldownAck.error.code).toBe('SOUNDPAD_COOLDOWN_ACTIVE');
    }

    // Both leave voice -> lifecycle empties room and clears cooldown
    await emitWithAck(sockA, VOICE_WS_EVENTS.LEAVE, { channelId: voiceChannel!.id });
    await emitWithAck(sockB, VOICE_WS_EVENTS.LEAVE, { channelId: voiceChannel!.id });
    await new Promise((r) => setTimeout(r, 30));

    // Rejoin A -> cooldown was cleared so immediate play works
    await emitWithAck(sockA, VOICE_WS_EVENTS.JOIN, { channelId: voiceChannel!.id, muted: false });
    const afterCleanupAck = await emitWithAck<SoundpadPlayAckData>(
      sockA,
      SOUNDPAD_WS_EVENTS.PLAY,
      { channelId: voiceChannel!.id, soundId: airhorn!.id },
    );
    expect(afterCleanupAck.ok).toBe(true);

    // 6. Delete permissions: official -> 403, other user -> 403, owner -> 204
    const delOfficial = await fetch(`${baseUrl}/soundpad/sounds/${airhorn!.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(delOfficial.status).toBe(403);

    const delOther = await fetch(`${baseUrl}/soundpad/sounds/${personalSound.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userB.accessToken}` },
    });
    expect(delOther.status).toBe(403);

    const delOwner = await fetch(`${baseUrl}/soundpad/sounds/${personalSound.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userA.accessToken}` },
    });
    expect(delOwner.status).toBe(204);

    const afterDelete = await fetch(`${originUrl}${personalSound.audioUrl}`);
    expect(afterDelete.status).toBe(404);
  });
});
