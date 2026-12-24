import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import {
  TOKEN_SERVICE_PORT,
  type TokenServicePort,
} from '../../../modules/auth/domain/ports/token-service.port';
import { DomainError } from '../../domain/errors/domain.error';
import type { AuthenticatedUser } from '../decorators/current-user.decorator';

interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(TOKEN_SERVICE_PORT)
    private readonly tokenService: TokenServicePort,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new DomainError('UNAUTHORIZED', 'Autenticacao obrigatoria.');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new DomainError('UNAUTHORIZED', 'Token de acesso ausente.');
    }

    const payload = await this.tokenService.verify(token);
    if (!payload) {
      throw new DomainError('UNAUTHORIZED', 'Token de acesso invalido ou expirado.');
    }

    request.user = {
      userId: payload.sub,
      username: payload.username,
      jti: payload.jti,
      exp: payload.exp,
    };
    return true;
  }
}
