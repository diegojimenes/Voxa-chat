import type { MusicActionAckData } from '@voxa/contracts';
import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class StopMusicUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  execute(channelId: string, userId: string): Promise<MusicActionAckData> {
    return this.orchestrator.stop(channelId, userId);
  }
}
