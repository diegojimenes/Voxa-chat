import { Injectable, Logger } from '@nestjs/common';
import type {
  VoiceRoomEmptyEvent,
  VoiceRoomEmptyListener,
  VoiceRoomLifecyclePort,
} from '../../domain/ports/voice-room-lifecycle.port';

@Injectable()
export class InMemoryVoiceRoomLifecycleBus implements VoiceRoomLifecyclePort {
  private readonly logger = new Logger(InMemoryVoiceRoomLifecycleBus.name);
  private readonly listeners = new Set<VoiceRoomEmptyListener>();

  subscribeToRoomEmpty(listener: VoiceRoomEmptyListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notifyRoomEmpty(event: VoiceRoomEmptyEvent): void {
    for (const listener of this.listeners) {
      queueMicrotask(() => {
        try {
          void Promise.resolve(listener(event)).catch((error: unknown) => {
            this.logger.warn(
              `Voice room empty listener failed (${event.reason}, ${event.channelId}): ${error instanceof Error ? error.name : 'unknown'}`,
            );
          });
        } catch (error: unknown) {
          this.logger.warn(
            `Voice room empty listener failed (${event.reason}, ${event.channelId}): ${error instanceof Error ? error.name : 'unknown'}`,
          );
        }
      });
    }
  }
}
