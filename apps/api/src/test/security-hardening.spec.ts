import 'reflect-metadata';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  PRESENCE_WS_EVENTS,
  VOICE_WS_EVENTS,
  updateProfileRequestSchema,
  voiceSignalIceCandidatePayloadSchema,
  voiceSignalOfferPayloadSchema,
} from '@voxa/contracts';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { configureApp } from '../bootstrap';
import { sanitizeMetaImageUrl } from '../modules/feed/infrastructure/links/html-metadata.parser';
import { isBlockedIp } from '../modules/feed/infrastructure/links/ip-blocklist';
import { MagicBytesImageValidator } from '../modules/media/infrastructure/validation/magic-bytes-image.validator';
import { StreamSoundpadAudioUseCase } from '../modules/soundpad/application/use-cases/stream-soundpad-audio.use-case';
import { MagicBytesAudioValidator } from '../modules/soundpad/infrastructure/validation/magic-bytes-audio.validator';
import { ENV_CONFIG, loadEnvConfig, type EnvConfig } from '../shared/infrastructure/config/env.config';
import { ScryptPasswordHasher } from '../shared/infrastructure/crypto/scrypt-password-hasher';
import { FixedWindowRateLimiter } from '../shared/infrastructure/security/http-rate-limiter.middleware';

// Valid 1x1 PNG
const VALID_1X1_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

function buildSyntheticWebmWithMismatchedCluster(infoDurationMs: number, clusterTimecodeMs: number): Buffer {
  // EBML header with DocType = "webm"
  const docType = Buffer.concat([Buffer.from([0x42, 0x82, 0x84]), Buffer.from('webm', 'ascii')]);
  const ebmlHeader = Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x80 | docType.length]),
    docType,
  ]);

  // Info: TimecodeScale = 1_000_000 (0x0f4240), Duration = float64BE(infoDurationMs)
  const tcScale = Buffer.from([0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40]);
  const durBuf = Buffer.alloc(8);
  durBuf.writeDoubleBE(infoDurationMs, 0);
  const durEl = Buffer.concat([Buffer.from([0x44, 0x89, 0x88]), durBuf]);
  const infoBody = Buffer.concat([tcScale, durEl]);
  const info = Buffer.concat([Buffer.from([0x15, 0x49, 0xa9, 0x66, 0x80 | infoBody.length]), infoBody]);

  // Tracks -> TrackEntry -> TrackType = 2 (audio)
  const trackType = Buffer.from([0x83, 0x81, 0x02]);
  const trackEntry = Buffer.concat([Buffer.from([0xae, 0x80 | trackType.length]), trackType]);
  const tracks = Buffer.concat([Buffer.from([0x16, 0x54, 0xae, 0x6b, 0x80 | trackEntry.length]), trackEntry]);

  // Cluster -> Timecode = clusterTimecodeMs (uint32BE)
  const tcVal = Buffer.alloc(4);
  tcVal.writeUInt32BE(clusterTimecodeMs, 0);
  const clusterTc = Buffer.concat([Buffer.from([0xe7, 0x84]), tcVal]);
  const cluster = Buffer.concat([Buffer.from([0x1f, 0x43, 0xb6, 0x75, 0x80 | clusterTc.length]), clusterTc]);

  const segBody = Buffer.concat([info, tracks, cluster]);
  const segment = Buffer.concat([
    Buffer.from([0x18, 0x53, 0x80, 0x67, 0x40 | ((segBody.length >> 8) & 0x3f), segBody.length & 0xff]),
    segBody,
  ]);
  return Buffer.concat([ebmlHeader, segment]);
}

describe('Security Hardening Suite (SEC-01..SEC-17)', () => {
  describe('Unit checks (SEC-01, SEC-04, SEC-09, SEC-10, SEC-11, SEC-13, SEC-14, SEC-15, SEC-17)', () => {
    it('SEC-01: fails fast in production when secrets are weak or default placeholders', () => {
      expect(() =>
        loadEnvConfig({
          NODE_ENV: 'production',
          JWT_SECRET: 'trocar-por-segredo-forte-em-producao',
          MUSIC_STREAM_TOKEN_SECRET: 'a'.repeat(40),
          SOUNDPAD_STREAM_TOKEN_SECRET: 'b'.repeat(40),
          MEDIA_TOKEN_SECRET: 'c'.repeat(40),
        }),
      ).toThrow(/JWT_SECRET/i);

      expect(() =>
        loadEnvConfig({
          NODE_ENV: 'production',
          JWT_SECRET: 'short',
          MUSIC_STREAM_TOKEN_SECRET: 'a'.repeat(40),
          SOUNDPAD_STREAM_TOKEN_SECRET: 'b'.repeat(40),
          MEDIA_TOKEN_SECRET: 'c'.repeat(40),
        }),
      ).toThrow(/JWT_SECRET/i);

      const prod = loadEnvConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'prod-secret-jwt-value-1234567890abcdef',
        MUSIC_STREAM_TOKEN_SECRET: 'prod-secret-music-value-1234567890abcd',
        SOUNDPAD_STREAM_TOKEN_SECRET: 'prod-secret-soundpad-1234567890abcdef',
        MEDIA_TOKEN_SECRET: 'prod-secret-media-value-1234567890abcd',
        INVITE_ADMIN_SECRET: 'prod-secret-invitation-value-1234567890abcd',
      });
      expect(prod.HOST).toBe('127.0.0.1');
      expect(prod.RATE_LIMIT_ENABLED).toBe(true);
    });

    it('SEC-04: FixedWindowRateLimiter enforces request cap and returns retryAfterSec', () => {
      const limiter = new FixedWindowRateLimiter();
      const now = 1_000_000;
      expect(limiter.consume('ip:1', 2, 60_000, now).allowed).toBe(true);
      expect(limiter.consume('ip:1', 2, 60_000, now + 10).allowed).toBe(true);
      const blocked = limiter.consume('ip:1', 2, 60_000, now + 20);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
    });

    it('SEC-09: blocks IPv6 transition/NAT64/6to4/Teredo/site-local ranges and http:// meta images', () => {
      expect(isBlockedIp('64:ff9b::127.0.0.1')).toBe(true);
      expect(isBlockedIp('64:ff9b:1::10.0.0.1')).toBe(true);
      expect(isBlockedIp('::127.0.0.1')).toBe(true);
      expect(isBlockedIp('2002:7f00:1::')).toBe(true);
      expect(isBlockedIp('2001:0::1')).toBe(true);
      expect(isBlockedIp('2001:db8::1')).toBe(true);
      expect(isBlockedIp('100::1')).toBe(true);
      expect(isBlockedIp('fec0::1')).toBe(true);
      expect(isBlockedIp('2606:4700:4700::1111')).toBe(false);

      expect(sanitizeMetaImageUrl('http://example.com/a.png', 'https://example.com')).toBeNull();
      expect(sanitizeMetaImageUrl('https://example.com/a.png', 'https://example.com')).toBe(
        'https://example.com/a.png',
      );
    });

    it('SEC-10: StreamSoundpadAudioUseCase rejects room token when voice room has no active participants', async () => {
      const useCase = new StreamSoundpadAudioUseCase(
        { findById: async () => null } as never,
        { stat: async () => null, openReadStream: async () => null } as never,
        {
          verify: () => ({
            scope: 'room',
            soundId: 's1',
            channelId: 'ch-empty',
            exp: Math.floor(Date.now() / 1000) + 60,
          }),
        } as never,
        {
          isUserInRoom: () => false,
          hasActiveParticipants: () => false,
        },
      );

      await expect(
        useCase.resolveForStream({ soundId: 's1', token: 'fake-room-token' }),
      ).rejects.toThrow(/inativa|expirado/i);
    });

    it('SEC-11: ScryptPasswordHasher uses N=32768, rejects malformed hashes, and keeps N=16384 compatibility', async () => {
      const hasher = new ScryptPasswordHasher();
      const hash = await hasher.hash('SuperSecret123!');
      expect(hash.startsWith('scrypt$32768$8$1$')).toBe(true);
      expect(await hasher.verify('SuperSecret123!', hash)).toBe(true);
      expect(await hasher.verify('WrongPassword', hash)).toBe(false);

      // Malformed / weak / non-hex hashes must return false cleanly
      expect(await hasher.verify('any', 'scrypt$16384$8$1$zzzz$zzzz')).toBe(false);
      expect(await hasher.verify('any', 'scrypt$1024$8$1$00112233445566778899aabbccddeeff$00')).toBe(false);
      expect(await hasher.verify('any', 'scrypt$16384$8$1$$')).toBe(false);
    });

    it('SEC-13: MagicBytesImageValidator rejects decompression bomb PNG (> 8192px)', () => {
      const validator = new MagicBytesImageValidator();
      const bombPng = Buffer.from(VALID_1X1_PNG);
      // Overwrite IHDR width (offset 16) to 16384
      bombPng.writeUInt32BE(16384, 16);
      expect(() => validator.validate(bombPng, 'feed')).toThrow(/8192/);
    });

    it('SEC-14 & SEC-15: Zod contracts reject insecure avatarUrl and oversized WebRTC SDP/ICE', () => {
      expect(updateProfileRequestSchema.safeParse({ avatarUrl: 'http://evil.com/x.png' }).success).toBe(false);
      expect(updateProfileRequestSchema.safeParse({ avatarUrl: 'https://127.0.0.1/x.png' }).success).toBe(false);
      expect(updateProfileRequestSchema.safeParse({ avatarUrl: 'https://user:pass@cdn.example.com/a.png' }).success).toBe(false);
      expect(updateProfileRequestSchema.safeParse({ avatarUrl: '/api/v1/media/chat/a.png?token=abc' }).success).toBe(true);
      expect(updateProfileRequestSchema.safeParse({ avatarUrl: 'https://cdn.example.com/avatar.png' }).success).toBe(true);

      expect(
        voiceSignalOfferPayloadSchema.safeParse({
          channelId: '11111111-1111-4111-8111-111111111111',
          targetUserId: '22222222-2222-4222-8222-222222222222',
          sdp: { type: 'offer', sdp: 'a'.repeat(70_000) },
          reason: 'initial',
        }).success,
      ).toBe(false);

      expect(
        voiceSignalIceCandidatePayloadSchema.safeParse({
          channelId: '11111111-1111-4111-8111-111111111111',
          targetUserId: '22222222-2222-4222-8222-222222222222',
          candidate: { candidate: 'a'.repeat(5000), sdpMid: '0', sdpMLineIndex: 0 },
        }).success,
      ).toBe(false);
    });

    it('SEC-17: WebM validator uses max(Info.Duration, Cluster timecode) to block spoofed short header', () => {
      const validator = new MagicBytesAudioValidator();
      const spoofed = buildSyntheticWebmWithMismatchedCluster(1000, 15_000);
      expect(() => validator.validate(spoofed)).toThrow(/10s|10 segundos/i);
    });
  });

  describe('HTTP & Socket.IO Integration (SEC-02, SEC-03, SEC-05, SEC-06, SEC-07, SEC-14)', () => {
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
    let originUrl: string;
    let tmpDir: string;
    let originalEnv: NodeJS.ProcessEnv;

    beforeAll(async () => {
      originalEnv = { ...process.env };
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voxa-sec-'));
      const testEnv = loadEnvConfig({
        NODE_ENV: 'test',
        SQLITE_PATH: ':memory:',
      INVITE_ADMIN_SECRET: 'test-invite-admin-secret-32-character-long',
        MEDIA_LOCAL_DIR: path.join(tmpDir, 'media'),
        SOUNDPAD_LOCAL_DIR: path.join(tmpDir, 'soundpad'),
        CORS_ORIGIN: 'http://allowed.voxa.local:5173',
        RATE_LIMIT_ENABLED: 'false',
      });

      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(ENV_CONFIG)
        .useValue(testEnv)
        .compile();

      app = moduleRef.createNestApplication();
      const env = app.get<EnvConfig>(ENV_CONFIG);
      configureApp(app, env);
      await app.init();
      await app.listen(0, '127.0.0.1');

      const addr = app.getHttpServer().address() as AddressInfo;
      originUrl = `http://127.0.0.1:${addr.port}`;
      baseUrl = `${originUrl}/api/v1`;
    });

    afterAll(async () => {
      await app?.close();
      process.env = originalEnv;
      if (tmpDir) {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    async function register(username: string): Promise<{ token: string; userId: string }> {
      const res = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
        inviteCode: await issueInviteCode(),
          username,
          email: `${username}@voxa.dev`,
          displayName: username,
          password: 'Password123!',
        }),
      });
      expect(res.status).toBe(201);
      const body = (await res.json()) as { accessToken: string; user: { id: string } };
      return { token: body.accessToken, userId: body.user.id };
    }

    function connectSocket(token: string, origin = 'http://allowed.voxa.local:5173'): Promise<Socket> {
      return new Promise((resolve, reject) => {
        const s = io(originUrl, {
          auth: { token },
          extraHeaders: { origin },
          reconnection: false,
          transports: ['websocket'],
        });
        s.on('connect', () => resolve(s));
        s.on('connect_error', (err) => reject(err));
      });
    }

    it('SEC-06 & SEC-03: sets global security headers, hides X-Powered-By, and restricts CORS', async () => {
      const res = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'https://evil.example.com' },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('x-powered-by')).toBeNull();
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin');
      expect(res.headers.get('access-control-allow-origin')).toBeNull();

      const allowedRes = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'http://allowed.voxa.local:5173' },
      });
      expect(allowedRes.headers.get('access-control-allow-origin')).toBe('http://allowed.voxa.local:5173');
    });

    it('SEC-02: protects /api/v1/media/* with signed token or Bearer JWT and serves hardened headers', async () => {
      const alice = await register('sec_media_alice');
      const form = new FormData();
      form.append('file', new Blob([VALID_1X1_PNG], { type: 'image/png' }), 'ok.png');
      const upRes = await fetch(`${baseUrl}/media/upload?purpose=chat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: form,
      });
      expect(upRes.status).toBe(201);
      const uploaded = (await upRes.json()) as { mediaKey: string; url: string };
      expect(uploaded.url).toContain('?token=');

      // Unauthenticated without token -> 401
      const noAuth = await fetch(`${baseUrl}/media/${uploaded.mediaKey}`);
      expect(noAuth.status).toBe(401);

      // Forged token -> 401
      const badTok = await fetch(`${baseUrl}/media/${uploaded.mediaKey}?token=forged.sig`);
      expect(badTok.status).toBe(401);

      // Valid signed URL -> 200 with hardened headers
      const signed = await fetch(`${originUrl}${uploaded.url}`);
      expect(signed.status).toBe(200);
      expect(signed.headers.get('cache-control')).toContain('private');
      expect(signed.headers.get('content-security-policy')).toBe("default-src 'none'");
      expect(signed.headers.get('cross-origin-resource-policy')).toBe('cross-origin');

      // Valid Bearer JWT without query token -> 200
      const bearer = await fetch(`${baseUrl}/media/${uploaded.mediaKey}`, {
        headers: { Authorization: `Bearer ${alice.token}` },
      });
      expect(bearer.status).toBe(200);
    });

    it('SEC-05 & SEC-14: evicts user from voice room on leaveGroup and scopes presence:update away from strangers', async () => {
      const owner = await register('sec_owner');
      const member = await register('sec_member');
      const stranger = await register('sec_stranger');

      // Owner creates group
      const grpRes = await fetch(`${baseUrl}/groups`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${owner.token}`,
        },
        body: JSON.stringify({ name: 'Sec Group' }),
      });
      expect(grpRes.status).toBe(201);
      const grp = (await grpRes.json()) as {
        group: { id: string; inviteCode: string; channels: Array<{ id: string; type: string }> };
      };
      const voiceChannel = grp.group.channels.find((c) => c.type === 'VOICE')!;
      expect(voiceChannel).toBeDefined();

      // Member joins group
      const joinRes = await fetch(`${baseUrl}/groups/join`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${member.token}`,
        },
        body: JSON.stringify({ inviteCode: grp.group.inviteCode }),
      });
      expect(joinRes.status).toBe(200);

      // Connect stranger first, listen for presence:update about member
      const strangerSocket = await connectSocket(stranger.token);
      const strangerPresenceEvents: Array<{ userId: string; online: boolean }> = [];
      strangerSocket.on(PRESENCE_WS_EVENTS.UPDATE, (evt: { userId: string; online: boolean }) => {
        strangerPresenceEvents.push(evt);
      });

      const ownerSocket = await connectSocket(owner.token);
      const ownerPresenceEvents: Array<{ userId: string; online: boolean }> = [];
      ownerSocket.on(PRESENCE_WS_EVENTS.UPDATE, (evt: { userId: string; online: boolean }) => {
        ownerPresenceEvents.push(evt);
      });

      const memberSocket = await connectSocket(member.token);
      await new Promise((r) => setTimeout(r, 120));

      // SEC-14: Owner (same group) receives member's presence:update; stranger does NOT
      expect(ownerPresenceEvents.some((e) => e.userId === member.userId && e.online)).toBe(true);
      expect(strangerPresenceEvents.some((e) => e.userId === member.userId)).toBe(false);

      // Member joins voice room
      const voiceJoinAck = await new Promise<{ ok: boolean }>((resolve) => {
        memberSocket.emit(
          VOICE_WS_EVENTS.JOIN,
          { channelId: voiceChannel.id, muted: false, deafened: false },
          (ack: { ok: boolean }) => resolve(ack),
        );
      });
      expect(voiceJoinAck.ok).toBe(true);

      // Member leaves group via REST -> SEC-05 must evict from voice room!
      const leaveRes = await fetch(`${baseUrl}/groups/${grp.group.id}/leave`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${member.token}` },
      });
      expect(leaveRes.status).toBe(204);

      // Owner checks voice room state -> member must be gone
      const roomRes = await fetch(`${baseUrl}/channels/${voiceChannel.id}/voice-state`, {
        headers: { Authorization: `Bearer ${owner.token}` },
      });
      expect(roomRes.status).toBe(200);
      const roomBody = (await roomRes.json()) as { participants: Array<{ userId: string }> };
      expect(roomBody.participants.some((p) => p.userId === member.userId)).toBe(false);

      // SEC-16: Non-UUID route params are rejected with 400 VALIDATION_ERROR
      const badUuidRes = await fetch(`${baseUrl}/groups/not-a-uuid`, {
        headers: { Authorization: `Bearer ${owner.token}` },
      });
      expect(badUuidRes.status).toBe(400);

      memberSocket.disconnect();
      ownerSocket.disconnect();
      strangerSocket.disconnect();
    });
  });
});
