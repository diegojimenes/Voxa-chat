import type { SoundpadMimeType } from '@voxa/contracts';
import type { SoundpadAudioExtension } from '../value-objects/audio-format';

export const SOUNDPAD_AUDIO_VALIDATOR_PORT = Symbol('SOUNDPAD_AUDIO_VALIDATOR_PORT');

export interface ValidatedSoundpadAudio {
  mimeType: SoundpadMimeType;
  extension: SoundpadAudioExtension;
  sizeBytes: number;
  durationMs: number;
}

export interface SoundpadAudioValidatorPort {
  validate(buffer: Buffer): ValidatedSoundpadAudio;
}
