export const MUSIC_PROVIDER_PORT = Symbol('MUSIC_PROVIDER_PORT');

export interface MusicCandidate {
  trackId: string;
  title: string;
  channelName: string;
  durationSec: number;
  thumbnailUrl: string;
}

export interface MusicTrackInspection extends MusicCandidate {
  isLive: boolean;
  isAvailable: boolean;
  canonicalUrl: string;
}

export interface MusicDownloadInput {
  trackId: string;
  stagingDir: string;
  maxBytes: number;
  signal: AbortSignal;
}

export interface MusicDownloadOutput {
  filePath: string;
  mimeType: 'audio/mp4' | 'audio/webm';
  sizeBytes: number;
}

export interface MusicProviderPort {
  search(
    query: string,
    options: { limit: number; signal: AbortSignal },
  ): Promise<MusicCandidate[]>;
  inspect(trackId: string, options: { signal: AbortSignal }): Promise<MusicTrackInspection>;
  downloadAudio(input: MusicDownloadInput): Promise<MusicDownloadOutput>;
}
