import type { MusicRoomStateDto } from '@voxa/contracts';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import {
  createEmptyMusicRoom,
  durationMsOf,
  positionMsOf,
  type MusicPlaybackMode,
  type MusicRoomRecord,
} from '../../domain/entities/music-room';
import type { StreamTokenServicePort } from '../../domain/ports/stream-token.port';

export class MusicStateMapper {
  constructor(
    private readonly clock: ClockPort,
    private readonly tokenPort: StreamTokenServicePort,
    private readonly maxQueueSize: number,
    private readonly playbackMode: MusicPlaybackMode = 'client_sync',
  ) {}

  toDto(record: MusicRoomRecord | null, channelId: string): MusicRoomStateDto {
    const effective = record ?? createEmptyMusicRoom(channelId);
    const nowMs = this.clock.nowMs();
    const durationMs = durationMsOf(effective.currentTrack);

    let streamUrl: string | null = null;
    let streamTokenExpiresAtMs: number | null = null;
    let audioMimeType: 'audio/mp4' | 'audio/webm' | null = null;

    if (
      this.playbackMode === 'server_stream' &&
      effective.prepared &&
      effective.currentTrack !== null &&
      (effective.status === 'playing' || effective.status === 'paused')
    ) {
      const signed = this.tokenPort.sign({
        channelId,
        trackId: effective.currentTrack.id,
      });
      streamUrl = `/api/v1/music/channels/${channelId}/stream/${effective.currentTrack.id}?token=${signed.token}`;
      streamTokenExpiresAtMs = signed.expiresAtMs;
      audioMimeType = effective.audioMimeType;
    }

    return {
      channelId,
      revision: effective.revision,
      status: effective.status,
      currentTrack: effective.currentTrack,
      queue: [...effective.queue],
      maxQueueSize: this.maxQueueSize,
      startedAtServerMs: effective.startedAtServerMs,
      pausedPositionMs: effective.pausedPositionMs,
      serverNowMs: nowMs,
      positionMs: positionMsOf(effective, nowMs),
      durationMs,
      streamUrl,
      streamTokenExpiresAtMs,
      audioMimeType,
      lastError: effective.lastError,
    };
  }
}