import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { EnvConfig } from '../../../../shared/infrastructure/config/env.config';
import { HmacStreamTokenService } from './hmac-stream-token.service';

const SECRET = 'voxa-local-dev-music-stream-secret-change-in-production-32chars';
const CHANNEL = '11111111-1111-4111-8111-111111111111';
const TRACK = 'dQw4w9WgXcQ';

function clock(nowMs: number): ClockPort {
  return {
    now: () => new Date(nowMs),
    nowIso: () => new Date(nowMs).toISOString(),
    nowMs: () => nowMs,
  };
}

function env(secret = SECRET, ttl = 1800): EnvConfig {
  return { MUSIC_STREAM_TOKEN_SECRET: secret, MUSIC_STREAM_TOKEN_TTL_SEC: ttl } as EnvConfig;
}

function expectInvalid(fn: () => unknown): void {
  try {
    fn();
    throw new Error('Expected invalid token');
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('MUSIC_STREAM_TOKEN_INVALID');
  }
}

describe('HmacStreamTokenService', () => {
  it('signs and verifies a valid token', () => {
    const service = new HmacStreamTokenService(env(), clock(1_000_000));
    const { token, expiresAtMs } = service.sign({ channelId: CHANNEL, trackId: TRACK });
    expect(token.split('.')).toHaveLength(2);
    expect(expiresAtMs).toBe((1000 + 1800) * 1000);
    expect(service.verify(token, { channelId: CHANNEL, trackId: TRACK })).toEqual({
      exp: 2800,
      expiresAtMs: 2_800_000,
    });
  });

  it('rejects tampered signature, wrong channel, wrong track, expiry and malformed tokens', () => {
    const service = new HmacStreamTokenService(env(), clock(1_000_000));
    const { token } = service.sign({ channelId: CHANNEL, trackId: TRACK });
    const [exp, sig] = token.split('.');
    const otherSig = (sig ?? '').slice(0, -1) + (sig?.endsWith('A') ? 'B' : 'A');

    expectInvalid(() => service.verify(`${exp}.${otherSig}`, { channelId: CHANNEL, trackId: TRACK }));
    expectInvalid(() => service.verify(token, { channelId: '22222222-2222-4222-8222-222222222222', trackId: TRACK }));
    expectInvalid(() => service.verify(token, { channelId: CHANNEL, trackId: 'bbbbbbbbbbb' }));
    expectInvalid(() => service.verify('', { channelId: CHANNEL, trackId: TRACK }));
    expectInvalid(() => service.verify('abc.def.ghi', { channelId: CHANNEL, trackId: TRACK }));
    expectInvalid(() => service.verify('notanumber.abc', { channelId: CHANNEL, trackId: TRACK }));
    expectInvalid(() => service.verify(`${exp}.short`, { channelId: CHANNEL, trackId: TRACK }));
    expectInvalid(() => service.verify(`${'9'.repeat(13)}.abc`, { channelId: CHANNEL, trackId: TRACK }));

    const expiredClock = clock(1_000_000 + 1801 * 1000);
    const expiredService = new HmacStreamTokenService(env(), expiredClock);
    expectInvalid(() => expiredService.verify(token, { channelId: CHANNEL, trackId: TRACK }));
  });

  it('rejects tokens signed with a different secret', () => {
    const signer = new HmacStreamTokenService(env(SECRET), clock(1_000_000));
    const verifier = new HmacStreamTokenService(env(`${SECRET}-other`), clock(1_000_000));
    const { token } = signer.sign({ channelId: CHANNEL, trackId: TRACK });
    expectInvalid(() => verifier.verify(token, { channelId: CHANNEL, trackId: TRACK }));
  });
});
