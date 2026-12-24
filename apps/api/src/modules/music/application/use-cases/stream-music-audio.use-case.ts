import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { PreparedAudioFile } from '../../domain/ports/music-audio-cache.port';
import type { MusicRoomOrchestrator } from '../services/music-room.orchestrator';

export class StreamMusicAudioUseCase {
  constructor(private readonly orchestrator: MusicRoomOrchestrator) {}

  async execute(channelId: string, trackId: string): Promise<PreparedAudioFile> {
    const prepared = await this.orchestrator.resolveStream(channelId, trackId);
    if (!prepared || prepared.sizeBytes <= 0) {
      throw new DomainError('MUSIC_TRACK_NOT_FOUND', 'Esta música não está mais disponível.');
    }
    return prepared;
  }
}
