import type { PreparedAudioFile } from '../../domain/ports/music-audio-cache.port';

export interface CacheMetaFile {
  trackId: string;
  fileName: 'audio.m4a' | 'audio.webm';
  mimeType: 'audio/mp4' | 'audio/webm';
  sizeBytes: number;
  durationSec: number;
  preparedAtMs: number;
}

export interface InflightDownload {
  controller: AbortController;
  waiters: number;
  promise: Promise<PreparedAudioFile>;
}

export interface CacheEntry extends PreparedAudioFile {
  preparedAtMs: number;
  lastAccessMs: number;
  leases: Set<string>;
}
