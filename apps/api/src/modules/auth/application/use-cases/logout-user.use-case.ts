import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';
import type { TokenServicePort } from '../../domain/ports/token-service.port';

export interface LogoutTokenMeta {
  jti?: string;
  exp?: number;
}

export class LogoutUserUseCase {
  constructor(
    private readonly realtime: RealtimeEmitterPort,
    private readonly tokenService?: TokenServicePort,
  ) {}

  async execute(userId: string, tokenMeta?: LogoutTokenMeta): Promise<void> {
    if (tokenMeta?.jti && this.tokenService?.revoke) {
      this.tokenService.revoke(tokenMeta.jti, tokenMeta.exp);
    }
    this.realtime.disconnectUserSockets(userId);
  }
}
