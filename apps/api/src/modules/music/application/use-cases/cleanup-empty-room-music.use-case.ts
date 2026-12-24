import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';
import type { VoiceRoomEmptyReason } from '../../../voice/domain/ports/voice-room-lifecycle.port';

export class CleanupEmptyRoomMusicUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  async execute(input: { channelId: string; reason: VoiceRoomEmptyReason }): Promise<void> {
    await this.orchestrator.cleanupEmptyRoom(input.channelId);
  }
}
