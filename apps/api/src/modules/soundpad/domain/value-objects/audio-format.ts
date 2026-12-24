import type { SoundpadMimeType } from '@voxa/contracts';

export type SoundpadAudioExtension = 'mp3' | 'ogg' | 'wav' | 'webm';

const MIME_TO_EXT: Record<SoundpadMimeType, SoundpadAudioExtension> = {
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/webm': 'webm',
};

const EXT_TO_MIME: Record<SoundpadAudioExtension, SoundpadMimeType> = {
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
};

export function mimeToSoundpadExtension(
  mimeType: SoundpadMimeType,
): SoundpadAudioExtension {
  return MIME_TO_EXT[mimeType];
}

export function soundpadExtensionToMime(
  ext: SoundpadAudioExtension,
): SoundpadMimeType {
  return EXT_TO_MIME[ext];
}
