import type { MusicDownloadOutput } from './music-provider.port';

export const MUSIC_AUDIO_CACHE_PORT = Symbol('MUSIC_AUDIO_CACHE_PORT');

export interface PreparedAudioFile {
  trackId: string;
  filePath: string;
  fileName: 'audio.m4a' | 'audio.webm';
  mimeType: 'audio/mp4' | 'audio/webm';
  sizeBytes: number;
  durationSec: number;
}

export interface MusicAudioCachePort {
  prepare(input: {
    trackId: string;
    leaseOwnerId: string;
    durationSec: number;
    expectedDurationMs: number;
    signal: AbortSignal;
    download: (stagingDir: string, signal: AbortSignal) => Promise<MusicDownloadOutput>;
  }): Promise<PreparedAudioFile>;
  resolve(trackId: string): Promise<PreparedAudioFile | null>;
  acquireLease(trackId: string, leaseOwnerId: string): void;
  releaseLease(trackId: string, leaseOwnerId: string): void;
  releaseRoom(leaseOwnerId: string, options?: { evictUnleased?: boolean }): Promise<void>;
  prune(nowMs?: number): Promise<{ removedEntries: number; freedBytes: number }>;
}
