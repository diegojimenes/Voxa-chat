import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  VOICE_ROOM_LIFECYCLE_PORT,
  type VoiceRoomLifecyclePort,
} from '../../../voice/domain/ports/voice-room-lifecycle.port';
import { CleanupEmptyRoomSoundpadUseCase } from '../../application/use-cases/cleanup-empty-room-soundpad.use-case';

@Injectable()
export class SoundpadRoomLifecycleListener implements OnModuleInit, OnModuleDestroy {
  private unsubscribe: (() => void) | null = null;

  constructor(
    @Inject(VOICE_ROOM_LIFECYCLE_PORT)
    private readonly lifecycle: VoiceRoomLifecyclePort,
    @Inject(CleanupEmptyRoomSoundpadUseCase)
    private readonly cleanupEmptyRoom: CleanupEmptyRoomSoundpadUseCase,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.lifecycle.subscribeToRoomEmpty((event) => {
      this.cleanupEmptyRoom.execute(event.channelId);
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }
}
