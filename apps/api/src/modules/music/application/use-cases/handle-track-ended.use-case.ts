import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class HandleTrackEndedUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  execute(input: {
    channelId: string;
    expectedTrackId: string;
    expectedStartedAtServerMs: number;
  }): Promise<void> {
    return this.orchestrator.handleTrackEnded(input);
  }
}
