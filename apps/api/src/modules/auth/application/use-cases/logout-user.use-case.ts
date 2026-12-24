import type { RealtimeEmitterPort } from '../../../../shared/domain/ports/realtime-emitter.port';

export class LogoutUserUseCase {
  constructor(private readonly realtime: RealtimeEmitterPort) {}

  async execute(userId: string): Promise<void> {
    this.realtime.disconnectUserSockets(userId);
  }
}
