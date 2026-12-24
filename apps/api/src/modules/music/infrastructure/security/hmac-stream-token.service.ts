import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import { CLOCK_PORT, type ClockPort } from '../../../../shared/domain/ports/clock.port';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type { StreamTokenServicePort } from '../../domain/ports/stream-token.port';

@Injectable()
export class HmacStreamTokenService implements StreamTokenServicePort {
  constructor(
    @Inject(ENV_CONFIG) private readonly env: EnvConfig,
    @Inject(CLOCK_PORT) private readonly clock: ClockPort,
  ) {}

  sign(input: { channelId: string; trackId: string }): {
    token: string;
    expiresAtMs: number;
  } {
    const exp = Math.floor(this.clock.nowMs() / 1000) + this.env.MUSIC_STREAM_TOKEN_TTL_SEC;
    const signature = this.computeSignature(input.channelId, input.trackId, exp);
    return { token: `${exp}.${signature}`, expiresAtMs: exp * 1000 };
  }

  verify(
    token: string,
    expected: { channelId: string; trackId: string },
  ): { exp: number; expiresAtMs: number } {
    const invalid = (): never => {
      throw new DomainError(
        'MUSIC_STREAM_TOKEN_INVALID',
        'Link de áudio inválido ou expirado.',
      );
    };

    if (typeof token !== 'string' || token.length > 128) {
      return invalid();
    }
    const parts = token.split('.');
    if (parts.length !== 2) {
      return invalid();
    }
    const [expRaw, signature] = parts as [string, string];
    if (!/^\d{1,12}$/.test(expRaw) || !/^[A-Za-z0-9_-]+$/.test(signature)) {
      return invalid();
    }

    const exp = Number(expRaw);
    const expectedSignature = this.computeSignature(
      expected.channelId,
      expected.trackId,
      exp,
    );
    const actualBuf = Buffer.from(signature, 'utf8');
    const expectedBuf = Buffer.from(expectedSignature, 'utf8');
    if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
      return invalid();
    }
    if (exp * 1000 <= this.clock.nowMs()) {
      return invalid();
    }
    return { exp, expiresAtMs: exp * 1000 };
  }

  private computeSignature(channelId: string, trackId: string, exp: number): string {
    return createHmac('sha256', this.env.MUSIC_STREAM_TOKEN_SECRET)
      .update(`${channelId}\n${trackId}\n${exp}`)
      .digest('base64url');
  }
}
