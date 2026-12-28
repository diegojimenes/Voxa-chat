import {
  SOUNDPAD_ALLOWED_MIME_TYPES,
  SOUNDPAD_LABEL_MAX_LENGTH,
  SOUNDPAD_MAX_DURATION_MS,
  SOUNDPAD_MAX_SIZE_BYTES,
} from '@voxa/contracts';

const ALLOWED_EXTENSIONS = new Set(['mp3', 'ogg', 'wav', 'webm']);
const ALLOWED_MIME_ALIASES = new Set<string>([
  ...SOUNDPAD_ALLOWED_MIME_TYPES,
  'audio/mp3',
  'audio/x-wav',
  'audio/wave',
]);

export interface SoundpadFileBasicValidation {
  ok: boolean;
  error?: string;
}

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0 || idx === filename.length - 1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

export function validateSoundpadFileBasics(file: File): SoundpadFileBasicValidation {
  if (file.size <= 0) {
    return { ok: false, error: 'O arquivo de áudio está vazio.' };
  }

  const ext = getFileExtension(file.name);
  const mime = (file.type || '').toLowerCase().split(';')[0]?.trim() ?? '';

  const mimeOk = mime.length > 0 && ALLOWED_MIME_ALIASES.has(mime);
  const extOk = ext.length > 0 && ALLOWED_EXTENSIONS.has(ext);

  if (mime.length > 0 && !mimeOk) {
    return { ok: false, error: 'Formato inválido. Use MP3, OGG, WAV ou WebM.' };
  }

  if (mime.length === 0 && !extOk) {
    return { ok: false, error: 'Formato inválido. Use MP3, OGG, WAV ou WebM.' };
  }

  if (file.size > SOUNDPAD_MAX_SIZE_BYTES) {
    return { ok: false, error: 'O áudio deve ter no máximo 2 MB.' };
  }

  return { ok: true };
}

export function formatSoundpadDuration(durationMs: number): string {
  const safeMs = Math.max(100, durationMs);
  const sec = safeMs / 1000;
  if (sec >= 1) {
    const rounded = Math.round(sec * 10) / 10;
    return Number.isInteger(rounded)
      ? `${rounded}s`
      : `${rounded.toFixed(1).replace('.', ',')}s`;
  }
  const tenths = Math.max(0.1, Math.round(sec * 10) / 10);
  return `${tenths.toFixed(1).replace('.', ',')}s`;
}

export function validateSoundpadDurationMs(durationMs: number): SoundpadFileBasicValidation {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return { ok: false, error: 'Não foi possível ler este arquivo de áudio.' };
  }
  if (durationMs > SOUNDPAD_MAX_DURATION_MS) {
    return {
      ok: false,
      error: `O áudio precisa ter no máximo 10 segundos (este tem ${formatSoundpadDuration(durationMs)}).`,
    };
  }
  return { ok: true };
}

export function deriveDefaultSoundLabel(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  const cleaned = withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, SOUNDPAD_LABEL_MAX_LENGTH);
}

export async function measureAudioFileDurationMs(file: File): Promise<number> {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('Não foi possível ler este arquivo de áudio.');
  }

  const rawObjectUrl = URL.createObjectURL(file);
  let objectUrl: string;
  try {
    const parsed = new URL(rawObjectUrl);
    if (parsed.protocol !== 'blob:') {
      URL.revokeObjectURL(rawObjectUrl);
      throw new Error('Não foi possível ler este arquivo de áudio.');
    }
    objectUrl = parsed.href;
  } catch {
    URL.revokeObjectURL(rawObjectUrl);
    throw new Error('Não foi possível ler este arquivo de áudio.');
  }
  try {
    const durationSec = await new Promise<number>((resolve, reject) => {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';

      const cleanup = () => {
        audio.onloadedmetadata = null;
        audio.onerror = null;
        audio.removeAttribute('src');
        audio.load();
      };

      const timeoutId = window.setTimeout(() => {
        cleanup();
        reject(new Error('Não foi possível ler este arquivo de áudio.'));
      }, 5000);

      audio.onloadedmetadata = () => {
        window.clearTimeout(timeoutId);
        const value = audio.duration;
        cleanup();
        if (!Number.isFinite(value) || value <= 0) {
          reject(new Error('Não foi possível ler este arquivo de áudio.'));
          return;
        }
        resolve(value);
      };

      audio.onerror = () => {
        window.clearTimeout(timeoutId);
        cleanup();
        reject(new Error('Não foi possível ler este arquivo de áudio.'));
      };

      if (objectUrl.startsWith('blob:')) {
        audio.src = objectUrl;
      }
    });

    return Math.round(durationSec * 1000);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
