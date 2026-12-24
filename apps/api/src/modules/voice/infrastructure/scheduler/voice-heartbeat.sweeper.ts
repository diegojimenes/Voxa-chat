import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CleanupStaleVoiceSessionsUseCase } from '../../application/use-cases/cleanup-stale-voice-sessions.use-case';

const SWEEP_INTERVAL_MS = 10_000;

@Injectable()
export class VoiceHeartbeatSweeper implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VoiceHeartbeatSweeper.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(CleanupStaleVoiceSessionsUseCase)
    private readonly cleanupStaleSessions: CleanupStaleVoiceSessionsUseCase,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.cleanupStaleSessions.execute().catch((err) => {
        this.logger.warn(`Erro ao limpar sessoes de voz expiradas: ${String(err)}`);
      });
    }, SWEEP_INTERVAL_MS);

    // Prevent timer from keeping Vitest / CLI shutdown alive
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
