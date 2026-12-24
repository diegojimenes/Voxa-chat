import type { MusicQueueRemoveAckData } from '@voxa/contracts';
import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class RemoveMusicFromQueueUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  execute(
    channelId: string,
    userId: string,
    trackId: string,
  ): Promise<MusicQueueRemoveAckData> {
    return this.orchestrator.removeFromQueue(channelId, userId, trackId);
  }
}
