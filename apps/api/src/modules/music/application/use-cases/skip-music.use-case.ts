import type { MusicActionAckData } from '@voxa/contracts';
import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class SkipMusicUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  execute(channelId: string, userId: string): Promise<MusicActionAckData> {
    return this.orchestrator.skip(channelId, userId);
  }
}
