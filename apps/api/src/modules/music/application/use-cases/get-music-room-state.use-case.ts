import type { MusicRoomStateDto } from '@voxa/contracts';
import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class GetMusicRoomStateUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  execute(channelId: string, userId: string): Promise<MusicRoomStateDto> {
    return this.orchestrator.getState(channelId, userId);
  }
}
