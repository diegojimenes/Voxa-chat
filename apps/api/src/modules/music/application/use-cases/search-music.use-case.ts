import type { MusicSearchResponse } from '@voxa/contracts';
import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class SearchMusicUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  async execute(input: {
    channelId: string;
    userId: string;
    query: string;
  }): Promise<MusicSearchResponse> {
    const result = await this.orchestrator.search(input.channelId, input.userId, input.query);
    return {
      query: result.query,
      results: result.results.map((item) => ({
        id: item.trackId,
        source: 'youtube',
        title: item.title,
        channelName: item.channelName,
        durationSec: item.durationSec,
        thumbnailUrl: item.thumbnailUrl,
      })),
    };
  }
}
