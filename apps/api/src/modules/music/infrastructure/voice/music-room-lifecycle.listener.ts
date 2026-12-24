import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  VOICE_ROOM_LIFECYCLE_PORT,
  type VoiceRoomLifecyclePort,
} from '../../../voice/domain/ports/voice-room-lifecycle.port';
import { CleanupEmptyRoomMusicUseCase } from '../../application/use-cases/cleanup-empty-room-music.use-case';

@Injectable()
export class MusicRoomLifecycleListener implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MusicRoomLifecycleListener.name);
  private unsubscribe?: () => void;

  constructor(
    @Inject(VOICE_ROOM_LIFECYCLE_PORT)
    private readonly lifecycle: VoiceRoomLifecyclePort,
    @Inject(CleanupEmptyRoomMusicUseCase)
    private readonly cleanupEmptyRoom: CleanupEmptyRoomMusicUseCase,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.lifecycle.subscribeToRoomEmpty((event) => {
      void this.cleanupEmptyRoom
        .execute({ channelId: event.channelId, reason: event.reason })
        .catch((error: unknown) => {
          this.logger.warn(
            `music.lifecycle.cleanup_failed reason=${event.reason} category=${error instanceof Error ? error.name : 'unknown'}`,
          );
        });
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }
}
