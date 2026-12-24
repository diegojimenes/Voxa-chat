import type { MusicActionAckData } from '@voxa/contracts';
import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class SeekMusicUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  execute(channelId: string, userId: string, positionMs: number): Promise<MusicActionAckData> {
    return this.orchestrator.seek(channelId, userId, positionMs);
  }
}
