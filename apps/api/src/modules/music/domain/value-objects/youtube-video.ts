import { MUSIC_THUMBNAIL_BASE_URL } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';

const YOUTUBE_HOST_ALLOWLIST = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

export const YOUTUBE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

export interface ParsedYouTubeUrl {
  trackId: string;
  canonicalUrl: string;
  thumbnailUrl: string;
}

export function isValidYouTubeVideoId(value: unknown): value is string {
  return typeof value === 'string' && YOUTUBE_VIDEO_ID_REGEX.test(value);
}

export function parseTrackId(trackId: string): string {
  if (!isValidYouTubeVideoId(trackId)) {
    throw new DomainError(
      'MUSIC_INVALID_URL',
      'Esse link do YouTube não é válido.',
    );
  }
  return trackId;
}

export function canonicalYouTubeUrl(trackId: string): string {
  return `https://www.youtube.com/watch?v=${parseTrackId(trackId)}`;
}

export function thumbnailUrlFor(trackId: string): string {
  return `${MUSIC_THUMBNAIL_BASE_URL}/${parseTrackId(trackId)}/mqdefault.jpg`;
}

export function sanitizeMusicText(
  value: unknown,
  maxLength: number,
  fallback: string,
): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (cleaned.length === 0) {
    return fallback;
  }
  return cleaned.slice(0, maxLength);
}

/** Strict allowlist parser; rebuilt canonical URL is the only value forwarded to yt-dlp. */
export function parseYouTubeUrl(raw: string): ParsedYouTubeUrl {
  const invalid = (): never => {
    throw new DomainError(
      'MUSIC_INVALID_URL',
      'Esse link do YouTube não é válido.',
    );
  };

  if (typeof raw !== 'string') {
    return invalid();
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 512) {
    return invalid();
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return invalid();
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return invalid();
  }
  if (url.username !== '' || url.password !== '' || url.port !== '') {
    return invalid();
  }

  const hostname = url.hostname.toLowerCase();
  if (hostname.endsWith('.') || !YOUTUBE_HOST_ALLOWLIST.has(hostname)) {
    return invalid();
  }

  const segments = url.pathname.split('/').filter((part) => part.length > 0);
  let trackId: string | null = null;

  if (hostname === 'youtu.be') {
    if (segments.length !== 1) {
      return invalid();
    }
    trackId = segments[0] ?? null;
  } else if (url.pathname === '/watch') {
    const allV = url.searchParams.getAll('v');
    if (allV.length !== 1) {
      return invalid();
    }
    trackId = allV[0] ?? null;
  } else if (
    (segments.length === 2 && segments[0] === 'shorts') ||
    (segments.length === 2 && segments[0] === 'live')
  ) {
    trackId = segments[1] ?? null;
  }

  if (!isValidYouTubeVideoId(trackId)) {
    return invalid();
  }

  return {
    trackId,
    canonicalUrl: canonicalYouTubeUrl(trackId),
    thumbnailUrl: thumbnailUrlFor(trackId),
  };
}
