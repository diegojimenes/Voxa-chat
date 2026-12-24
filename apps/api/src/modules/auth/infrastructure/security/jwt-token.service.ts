import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { ENV_CONFIG, type EnvConfig } from '../../../../shared/infrastructure/config/env.config';
import type {
  TokenPayload,
  TokenServicePort,
} from '../../domain/ports/token-service.port';

const JWT_ALGORITHM = 'HS256' as const;
const JWT_ISSUER = 'voxa-api';
const JWT_AUDIENCE = 'voxa-web';
const DEFAULT_REVOKE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class JwtTokenService implements TokenServicePort {
  private readonly secret: string;
  private readonly expiresIn: SignOptions['expiresIn'];
  private readonly revokedJtis = new Map<string, number>();

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    this.secret = env.JWT_SECRET;
    this.expiresIn = env.JWT_EXPIRES_IN as SignOptions['expiresIn'];
  }

  async sign(payload: TokenPayload): Promise<string> {
    return jwt.sign(
      { username: payload.username },
      this.secret,
      {
        algorithm: JWT_ALGORITHM,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        subject: payload.sub,
        jwtid: payload.jti ?? randomUUID(),
        expiresIn: this.expiresIn,
      },
    );
  }

  async verify(token: string): Promise<TokenPayload | null> {
    try {
      const decoded = jwt.verify(token, this.secret, {
        algorithms: [JWT_ALGORITHM],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });
      if (typeof decoded !== 'object' || decoded === null) {
        return null;
      }
      const sub = typeof decoded.sub === 'string' ? decoded.sub : null;
      const username =
        'username' in decoded && typeof decoded.username === 'string'
          ? decoded.username
          : null;
      if (!sub || !username) {
        return null;
      }
      const jti = typeof decoded.jti === 'string' ? decoded.jti : undefined;
      const exp = typeof decoded.exp === 'number' ? decoded.exp : undefined;
      if (jti && this.isRevoked(jti)) {
        return null;
      }
      return { sub, username, jti, exp };
    } catch {
      return null;
    }
  }

  revoke(jti: string, expSec?: number): void {
    const now = Date.now();
    this.pruneExpired(now);
    const expiresAtMs =
      typeof expSec === 'number' && Number.isFinite(expSec) && expSec > 0
        ? expSec * 1000
        : now + DEFAULT_REVOKE_TTL_MS;
    if (expiresAtMs > now) {
      this.revokedJtis.set(jti, expiresAtMs);
    }
  }

  private isRevoked(jti: string): boolean {
    const expiresAtMs = this.revokedJtis.get(jti);
    if (expiresAtMs === undefined) {
      return false;
    }
    if (expiresAtMs <= Date.now()) {
      this.revokedJtis.delete(jti);
      return false;
    }
    return true;
  }

  private pruneExpired(now: number): void {
    for (const [jti, expiresAtMs] of this.revokedJtis.entries()) {
      if (expiresAtMs <= now) {
        this.revokedJtis.delete(jti);
      }
    }
  }
}
