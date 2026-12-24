import type { MusicQueueAddAckData } from '@voxa/contracts';
import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class AddMusicToQueueUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  execute(input: {
    channelId: string;
    userId: string;
    trackId?: string;
    url?: string;
  }): Promise<MusicQueueAddAckData> {
    return this.orchestrator.addToQueue(input);
  }
}
