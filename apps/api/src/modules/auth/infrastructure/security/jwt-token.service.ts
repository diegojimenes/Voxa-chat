import { Inject, Injectable } from '@nestjs/common';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { ENV_CONFIG, type EnvConfig } from '../../../../shared/infrastructure/config/env.config';
import type {
  TokenPayload,
  TokenServicePort,
} from '../../domain/ports/token-service.port';

@Injectable()
export class JwtTokenService implements TokenServicePort {
  private readonly secret: string;
  private readonly expiresIn: SignOptions['expiresIn'];

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    this.secret = env.JWT_SECRET;
    this.expiresIn = env.JWT_EXPIRES_IN as SignOptions['expiresIn'];
  }

  async sign(payload: TokenPayload): Promise<string> {
    return jwt.sign(
      { username: payload.username },
      this.secret,
      {
        subject: payload.sub,
        expiresIn: this.expiresIn,
      },
    );
  }

  async verify(token: string): Promise<TokenPayload | null> {
    try {
      const decoded = jwt.verify(token, this.secret);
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
      return { sub, username };
    } catch {
      return null;
    }
  }
}
