export interface YouTubeLinkParseResult {
  ok: boolean;
  trackId: string | null;
  canonicalUrl: string | null;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

export function normalizeYouTubeInput(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:www\.|m\.|music\.)?youtube\.com\//i.test(trimmed) || /^youtu\.be\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function extractYouTubeVideoId(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(normalizeYouTubeInput(raw));
  } catch {
    return null;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (url.port) return null;

  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let id: string | null = null;
  const parts = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    if (parts.length === 1) id = parts[0] ?? null;
  } else if (url.pathname === '/watch') {
    id = url.searchParams.get('v');
  } else if (parts[0] === 'shorts' || parts[0] === 'live') {
    if (parts.length === 2) id = parts[1] ?? null;
  }

  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  return id;
}

export function parseYouTubeLinkInput(raw: string): YouTubeLinkParseResult {
  const trackId = extractYouTubeVideoId(raw);
  if (!trackId) {
    return { ok: false, trackId: null, canonicalUrl: null };
  }
  return {
    ok: true,
    trackId,
    canonicalUrl: `https://www.youtube.com/watch?v=${trackId}`,
  };
}

export function looksLikeYouTubeLinkInput(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const normalized = normalizeYouTubeInput(trimmed);
  try {
    const url = new URL(normalized);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (YOUTUBE_HOSTS.has(host)) return true;
    return /^https?:\/\//i.test(trimmed);
  } catch {
    return false;
  }
}
