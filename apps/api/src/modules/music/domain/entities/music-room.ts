import type {
  MusicLastError,
  MusicPlaybackStatus,
  MusicTrackDto,
} from '@voxa/contracts';

export type MusicPlaybackMode = 'client_sync' | 'server_stream';

export interface MusicRoomRecord {
  channelId: string;
  revision: number;
  status: MusicPlaybackStatus;
  currentTrack: MusicTrackDto | null;
  queue: MusicTrackDto[];
  startedAtServerMs: number | null;
  pausedPositionMs: number | null;
  prepared: boolean;
  audioMimeType: 'audio/mp4' | 'audio/webm' | null;
  lastError: MusicLastError | null;
  activeLoadId: string | null;
}

export function createEmptyMusicRoom(channelId: string): MusicRoomRecord {
  return {
    channelId,
    revision: 0,
    status: 'idle',
    currentTrack: null,
    queue: [],
    startedAtServerMs: null,
    pausedPositionMs: null,
    prepared: false,
    audioMimeType: null,
    lastError: null,
    activeLoadId: null,
  };
}

export function cloneMusicRoom(record: MusicRoomRecord): MusicRoomRecord {
  return {
    ...record,
    queue: [...record.queue],
    lastError: record.lastError ? { ...record.lastError } : null,
  };
}

export function durationMsOf(track: MusicTrackDto | null): number {
  return track ? Math.max(0, track.durationSec) * 1000 : 0;
}

export function positionMsOf(record: MusicRoomRecord, nowMs: number): number {
  const durationMs = durationMsOf(record.currentTrack);
  if (record.status === 'playing' && record.startedAtServerMs !== null) {
    const elapsed = Math.max(0, nowMs - record.startedAtServerMs);
    return durationMs > 0 ? Math.min(elapsed, durationMs) : elapsed;
  }
  if (record.status === 'paused' && record.pausedPositionMs !== null) {
    const paused = Math.max(0, record.pausedPositionMs);
    return durationMs > 0 ? Math.min(paused, durationMs) : paused;
  }
  return 0;
}

export function isTrackInRoom(record: MusicRoomRecord, trackId: string): boolean {
  return (
    record.currentTrack?.id === trackId || record.queue.some((item) => item.id === trackId)
  );
}

/** Pure state invariants enforced on every transition. */
export function assertMusicRoomInvariants(record: MusicRoomRecord): void {
  if (record.status === 'idle') {
    if (
      record.currentTrack !== null ||
      record.startedAtServerMs !== null ||
      record.pausedPositionMs !== null ||
      record.queue.length !== 0
    ) {
      throw new Error('Invalid idle music room state');
    }
  }
  if (record.status === 'loading') {
    if (
      record.currentTrack === null ||
      record.startedAtServerMs !== null ||
      record.pausedPositionMs !== null ||
      record.prepared ||
      record.lastError !== null
    ) {
      throw new Error('Invalid loading music room state');
    }
  }
  if (record.status === 'playing') {
    if (
      record.currentTrack === null ||
      !record.prepared ||
      record.startedAtServerMs === null ||
      record.pausedPositionMs !== null ||
      record.lastError !== null
    ) {
      throw new Error('Invalid playing music room state');
    }
  }
  if (record.status === 'paused') {
    if (record.currentTrack === null || record.pausedPositionMs === null) {
      throw new Error('Invalid paused music room state');
    }
  }
}