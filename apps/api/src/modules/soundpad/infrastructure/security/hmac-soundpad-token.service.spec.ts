import { describe, expect, it } from 'vitest';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { EnvConfig } from '../../../../shared/infrastructure/config/env.config';
import { HmacSoundpadTokenService } from './hmac-soundpad-token.service';

const SOUND_A = '11111111-1111-4111-8111-111111111111';
const SOUND_B = '22222222-2222-4222-8222-222222222222';
const CHANNEL_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';

describe('HmacSoundpadTokenService', () => {
  let nowMs = 1_700_000_000_000;
  const clock: ClockPort = {
    now: () => new Date(nowMs),
    nowIso: () => new Date(nowMs).toISOString(),
    nowMs: () => nowMs,
  };
  const env = {
    SOUNDPAD_STREAM_TOKEN_SECRET: 'test-soundpad-secret-32-chars-minimum-123456',
    SOUNDPAD_ROOM_TOKEN_TTL_SEC: 60,
    SOUNDPAD_OWNER_TOKEN_TTL_SEC: 900,
  } as EnvConfig;

  const service = new HmacSoundpadTokenService(env, clock);

  it('signs and verifies room (60s) and owner (900s) tokens', () => {
    nowMs = 1_700_000_000_000;
    const room = service.signRoomToken({ soundId: SOUND_A, channelId: CHANNEL_ID });
    const verifiedRoom = service.verify(room.token, SOUND_A);
    expect(verifiedRoom.scope).toBe('room');
    expect(verifiedRoom.channelId).toBe(CHANNEL_ID);

    const owner = service.signOwnerToken({ soundId: SOUND_A, ownerId: USER_ID });
    const verifiedOwner = service.verify(owner.token, SOUND_A);
    expect(verifiedOwner.scope).toBe('owner');
    expect(verifiedOwner.ownerId).toBe(USER_ID);
  });

  it('rejects tampered, mismatched soundId, and expired tokens', () => {
    nowMs = 1_700_000_000_000;
    const room = service.signRoomToken({ soundId: SOUND_A, channelId: CHANNEL_ID });

    expect(() => service.verify(room.token, SOUND_B)).toThrow(/inválido ou expirado/);
    expect(() => service.verify(`${room.token}x`, SOUND_A)).toThrow(/inválido ou expirado/);
    expect(() => service.verify('bad-token', SOUND_A)).toThrow(/inválido ou expirado/);

    nowMs += 61_000;
    expect(() => service.verify(room.token, SOUND_A)).toThrow(/inválido ou expirado/);
  });
});
