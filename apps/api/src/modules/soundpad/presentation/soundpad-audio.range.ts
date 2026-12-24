import { DomainError } from '../../../shared/domain/errors/domain.error';

export interface SoundpadAudioRange {
  status: 200 | 206;
  start: number;
  end: number;
  length: number;
}

/** Pure inclusive-byte Range resolver (200 full / 206 partial / 416 invalid). */
export function resolveSoundpadAudioRange(
  header: string | undefined,
  sizeBytes: number,
): SoundpadAudioRange {
  const fail = (): never => {
    throw new DomainError(
      'SOUNDPAD_RANGE_NOT_SATISFIABLE',
      'Intervalo de áudio inválido.',
      { contentRange: `bytes */${sizeBytes}` },
    );
  };

  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) {
    return fail();
  }
  if (header === undefined || header.trim() === '') {
    return { status: 200, start: 0, end: sizeBytes - 1, length: sizeBytes };
  }

  const trimmed = header.trim();
  const match = /^bytes=(\d*)-(\d*)$/.exec(trimmed);
  if (!match) {
    return fail();
  }
  const startRaw = match[1] ?? '';
  const endRaw = match[2] ?? '';
  if (startRaw === '' && endRaw === '') {
    return fail();
  }

  let start: number;
  let end: number;
  if (startRaw === '') {
    const suffix = Number(endRaw);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) {
      return fail();
    }
    start = Math.max(0, sizeBytes - suffix);
    end = sizeBytes - 1;
  } else {
    start = Number(startRaw);
    if (!Number.isSafeInteger(start) || start >= sizeBytes) {
      return fail();
    }
    end = endRaw === '' ? sizeBytes - 1 : Math.min(Number(endRaw), sizeBytes - 1);
    if (!Number.isSafeInteger(end) || start > end) {
      return fail();
    }
  }

  return { status: 206, start, end, length: end - start + 1 };
}
