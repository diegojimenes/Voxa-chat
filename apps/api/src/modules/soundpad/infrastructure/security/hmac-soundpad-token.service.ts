import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import { CLOCK_PORT, type ClockPort } from '../../../../shared/domain/ports/clock.port';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type {
  SoundpadStreamTokenPort,
  VerifiedSoundpadToken,
} from '../../domain/ports/soundpad-stream-token.port';

interface TokenPayload {
  s: 'room' | 'owner';
  sid: string;
  cid?: string;
  uid?: string;
  exp: number;
}

const INVALID_TOKEN_MESSAGE = 'Link de áudio do Soundpad inválido ou expirado.';

@Injectable()
export class HmacSoundpadTokenService implements SoundpadStreamTokenPort {
  constructor(
    @Inject(ENV_CONFIG) private readonly env: EnvConfig,
    @Inject(CLOCK_PORT) private readonly clock: ClockPort,
  ) {}

  signRoomToken(input: { soundId: string; channelId: string }): {
    token: string;
    expiresAtMs: number;
  } {
    const exp = Math.floor(this.clock.nowMs() / 1000) + this.env.SOUNDPAD_ROOM_TOKEN_TTL_SEC;
    return this.signPayload({
      s: 'room',
      sid: input.soundId,
      cid: input.channelId,
      exp,
    });
  }

  signOwnerToken(input: { soundId: string; ownerId: string }): {
    token: string;
    expiresAtMs: number;
  } {
    const exp = Math.floor(this.clock.nowMs() / 1000) + this.env.SOUNDPAD_OWNER_TOKEN_TTL_SEC;
    return this.signPayload({
      s: 'owner',
      sid: input.soundId,
      uid: input.ownerId,
      exp,
    });
  }

  verify(token: string, expectedSoundId: string): VerifiedSoundpadToken {
    if (!token || typeof token !== 'string') {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }
    const [encoded, signature] = parts as [string, string];
    if (!encoded || !signature) {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }

    const expectedSig = this.computeSignature(encoded);
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }

    let payload: Partial<TokenPayload>;
    try {
      payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as Partial<TokenPayload>;
    } catch {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }

    if (
      (payload.s !== 'room' && payload.s !== 'owner') ||
      payload.sid !== expectedSoundId ||
      typeof payload.exp !== 'number' ||
      !Number.isInteger(payload.exp)
    ) {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }

    if (payload.s === 'room' && (!payload.cid || typeof payload.cid !== 'string')) {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }
    if (payload.s === 'owner' && (!payload.uid || typeof payload.uid !== 'string')) {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }

    const nowSec = Math.floor(this.clock.nowMs() / 1000);
    if (payload.exp <= nowSec) {
      throw new DomainError('SOUNDPAD_STREAM_TOKEN_INVALID', INVALID_TOKEN_MESSAGE);
    }

    return {
      scope: payload.s,
      soundId: payload.sid,
      ...(payload.cid ? { channelId: payload.cid } : {}),
      ...(payload.uid ? { ownerId: payload.uid } : {}),
      exp: payload.exp,
    };
  }

  private signPayload(payload: TokenPayload): {
    token: string;
    expiresAtMs: number;
  } {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = this.computeSignature(encoded);
    return {
      token: `${encoded}.${signature}`,
      expiresAtMs: payload.exp * 1000,
    };
  }

  private computeSignature(encoded: string): string {
    return createHmac('sha256', this.env.SOUNDPAD_STREAM_TOKEN_SECRET)
      .update(encoded)
      .digest('base64url');
  }
}
