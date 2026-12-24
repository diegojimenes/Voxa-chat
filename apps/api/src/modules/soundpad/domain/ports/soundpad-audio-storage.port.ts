import type { SoundpadMimeType } from '@voxa/contracts';

export const SOUNDPAD_AUDIO_STORAGE_PORT = Symbol('SOUNDPAD_AUDIO_STORAGE_PORT');

export interface StoredSoundpadAudioInfo {
  storageKey: string;
  sizeBytes: number;
}

export interface SoundpadAudioReadStream {
  sizeBytes: number;
  stream: unknown;
}

export interface SoundpadAudioStoragePort {
  save(input: {
    storageKey: string;
    buffer: Buffer;
    mimeType: SoundpadMimeType;
  }): Promise<StoredSoundpadAudioInfo>;
  stat(storageKey: string): Promise<{ sizeBytes: number } | null>;
  openReadStream(
    storageKey: string,
    range?: { start: number; end: number },
  ): Promise<SoundpadAudioReadStream | null>;
  delete(storageKey: string): Promise<void>;
}
