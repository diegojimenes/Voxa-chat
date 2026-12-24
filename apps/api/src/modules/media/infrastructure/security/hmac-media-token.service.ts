import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK_PORT, type ClockPort } from '../../../../shared/domain/ports/clock.port';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type { MediaTokenPort } from '../../domain/ports/media-token.port';

interface MediaTokenPayload {
  k: string;
  exp: number;
}

@Injectable()
export class HmacMediaTokenService implements MediaTokenPort {
  constructor(
    @Inject(ENV_CONFIG) private readonly env: EnvConfig,
    @Inject(CLOCK_PORT) private readonly clock: ClockPort,
  ) {}

  sign(mediaKey: string): { token: string; expiresAtMs: number } {
    const exp = Math.floor(this.clock.nowMs() / 1000) + this.env.MEDIA_TOKEN_TTL_SEC;
    const payload: MediaTokenPayload = { k: mediaKey, exp };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = this.computeSignature(encoded);
    return {
      token: `${encoded}.${sig}`,
      expiresAtMs: exp * 1000,
    };
  }

  verify(token: string, expectedMediaKey: string): boolean {
    if (!token || typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [encoded, signature] = parts as [string, string];
    if (!encoded || !signature) return false;

    const expectedSig = this.computeSignature(encoded);
    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      return false;
    }

    let payload: Partial<MediaTokenPayload>;
    try {
      payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as Partial<MediaTokenPayload>;
    } catch {
      return false;
    }

    if (
      payload.k !== expectedMediaKey ||
      typeof payload.exp !== 'number' ||
      !Number.isInteger(payload.exp)
    ) {
      return false;
    }

    const nowSec = Math.floor(this.clock.nowMs() / 1000);
    return payload.exp > nowSec;
  }

  private computeSignature(encoded: string): string {
    return createHmac('sha256', this.env.MEDIA_TOKEN_SECRET)
      .update(encoded)
      .digest('base64url');
  }
}
