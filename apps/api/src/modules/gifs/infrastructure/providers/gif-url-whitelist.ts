import { LOCAL_GIF_FILENAMES } from '../catalog/local-gif-catalog';

const LOCAL_GIF_PREFIX = '/api/v1/gifs/assets/';
const SAFE_GIF_FILENAME = /^[a-z0-9-]+\.gif$/;

const ALLOWED_EXTERNAL_GIF_HOSTS = new Set([
  'media.tenor.com',
  'c.tenor.com',
  'media.giphy.com',
  'media0.giphy.com',
  'media1.giphy.com',
  'media2.giphy.com',
  'media3.giphy.com',
  'media4.giphy.com',
  'i.giphy.com',
]);

export function isAllowedLocalGifUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith(LOCAL_GIF_PREFIX)) {
    return false;
  }
  const filename = trimmed.slice(LOCAL_GIF_PREFIX.length);
  return SAFE_GIF_FILENAME.test(filename) && LOCAL_GIF_FILENAMES.has(filename);
}

export function isAllowedExternalGifUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return ALLOWED_EXTERNAL_GIF_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isAllowedGifUrl(rawUrl: string): boolean {
  return isAllowedLocalGifUrl(rawUrl) || isAllowedExternalGifUrl(rawUrl);
}
