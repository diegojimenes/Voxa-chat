import {
  FEED_LINK_URL_MAX_LENGTH,
  type PostEmbedProvider,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_ID_RE = /^[A-Za-z0-9_-]{10,40}$/;
const SPOTIFY_TYPES = new Set(['track', 'album', 'playlist', 'episode']);
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);
const REDDIT_HOSTS = new Set([
  'reddit.com',
  'www.reddit.com',
  'old.reddit.com',
  'm.reddit.com',
  'np.reddit.com',
  'redd.it',
]);

export interface DetectedLinkEmbed {
  provider: PostEmbedProvider;
  canonicalUrl: string;
  videoId: string | null;
  embedUrl: string | null;
}

const TRAILING_DOTS = new Set(['.']);
const TRAILING_URL_PUNCTUATION = new Set([')', ',', '.', ';', '!', '?']);

function trimTrailingChars(value: string, chars: ReadonlySet<string>): string {
  let end = value.length;
  while (end > 0 && chars.has(value[end - 1]!)) {
    end -= 1;
  }
  return end === value.length ? value : value.slice(0, end);
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = trimTrailingChars(hostname.toLowerCase(), TRAILING_DOTS);
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '0.0.0.0' ||
    lower === '::' ||
    lower === '::1' ||
    lower === '[::]' ||
    lower === '[::1]'
  ) {
    return true;
  }
  return false;
}

export function parseAndValidatePublicUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > FEED_LINK_URL_MAX_LENGTH) {
    throw new DomainError('INVALID_EMBED_URL', 'Link inválido ou longo demais.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new DomainError('INVALID_EMBED_URL', 'Informe uma URL válida com http:// ou https://.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new DomainError(
      'INVALID_EMBED_URL',
      'Apenas links http:// ou https:// são permitidos.',
    );
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw new DomainError(
      'INVALID_EMBED_URL',
      'Links com credenciais embutidas não são permitidos.',
    );
  }

  if (
    parsed.port !== '' &&
    !(
      (parsed.protocol === 'http:' && parsed.port === '80') ||
      (parsed.protocol === 'https:' && parsed.port === '443')
    )
  ) {
    throw new DomainError(
      'INVALID_EMBED_URL',
      'Apenas portas padrão (80/443) são permitidas.',
    );
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new DomainError(
      'INVALID_EMBED_URL',
      'Este endereço não é permitido para prévia de link.',
    );
  }

  return parsed;
}

export function extractFirstUrlFromText(text: string): string | null {
  const match = /https?:\/\/[^\s<>"'`]+/i.exec(text);
  if (!match) {
    return null;
  }
  return trimTrailingChars(match[0], TRAILING_URL_PUNCTUATION);
}

function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  const segments = url.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be') {
    const candidate = segments[0] ?? '';
    return segments.length === 1 && YOUTUBE_ID_RE.test(candidate) ? candidate : null;
  }

  if (url.pathname === '/watch') {
    const vValues = url.searchParams.getAll('v');
    if (vValues.length !== 1) return null;
    const v = vValues[0] ?? '';
    return YOUTUBE_ID_RE.test(v) ? v : null;
  }

  if (
    segments.length === 2 &&
    (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live')
  ) {
    const candidate = segments[1] ?? '';
    return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
  }

  return null;
}

function extractSpotifyEmbed(url: URL): { type: string; id: string } | null {
  if (url.hostname.toLowerCase() !== 'open.spotify.com') {
    return null;
  }
  const segments = url.pathname.split('/').filter(Boolean);
  let idx = 0;
  if (segments[0]?.startsWith('intl-')) {
    idx = 1;
  }
  if (segments[idx] === 'embed') {
    idx += 1;
  }
  const type = segments[idx];
  const id = segments[idx + 1];
  if (!type || !id || !SPOTIFY_TYPES.has(type) || !SPOTIFY_ID_RE.test(id)) {
    return null;
  }
  return { type, id };
}

export function detectLinkEmbed(url: URL): DetectedLinkEmbed {
  const ytId = extractYouTubeVideoId(url);
  if (ytId) {
    return {
      provider: 'youtube',
      canonicalUrl: `https://www.youtube.com/watch?v=${ytId}`,
      videoId: ytId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}`,
    };
  }

  const spotify = extractSpotifyEmbed(url);
  if (spotify) {
    return {
      provider: 'spotify',
      canonicalUrl: `https://open.spotify.com/${spotify.type}/${spotify.id}`,
      videoId: null,
      embedUrl: `https://open.spotify.com/embed/${spotify.type}/${spotify.id}`,
    };
  }

  const host = url.hostname.toLowerCase();
  if (REDDIT_HOSTS.has(host)) {
    return {
      provider: 'reddit',
      canonicalUrl: url.toString(),
      videoId: null,
      embedUrl: null,
    };
  }

  return {
    provider: 'link',
    canonicalUrl: url.toString(),
    videoId: null,
    embedUrl: null,
  };
}
