import { webEnv } from '../../config/env';

export const SERVER_ASSET_PREFIXES = [
  '/api/v1/media/',
  '/api/v1/stickers/assets/',
  '/api/v1/gifs/assets/',
  '/api/v1/soundpad/',
  '/api/v1/music/',
] as const;

function hasServerAssetPrefix(value: string): boolean {
  return SERVER_ASSET_PREFIXES.some((prefix) => value.startsWith(prefix));
}

function getFallbackOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost';
}

export function resolveServerOrigin(baseUrl: string = webEnv.apiUrl): string {
  const fallbackOrigin = getFallbackOrigin();
  try {
    return new URL(baseUrl, fallbackOrigin).origin;
  } catch {
    return new URL(fallbackOrigin).origin;
  }
}

export function resolveServerAssetUrl(rawUrl: string, baseUrl?: string): string;
export function resolveServerAssetUrl(
  rawUrl: string | null | undefined,
  baseUrl?: string,
): string | null;
export function resolveServerAssetUrl(
  rawUrl: string | null | undefined,
  baseUrl?: string,
): string | null {
  if (rawUrl == null) {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return trimmed;
  }

  if (hasServerAssetPrefix(trimmed)) {
    return `${resolveServerOrigin(baseUrl)}${trimmed}`;
  }

  return trimmed;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function resolveServerMediaUrls<T>(value: T, serverOrigin: string): T {
  if (typeof value === 'string') {
    if (hasServerAssetPrefix(value)) {
      return `${serverOrigin}${value}` as T;
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveServerMediaUrls(item, serverOrigin)) as T;
  }

  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        resolveServerMediaUrls(item, serverOrigin),
      ]),
    ) as T;
  }

  return value;
}

export function toServerRelativeAssetPath(
  rawUrl: string | null | undefined,
  baseUrl?: string,
): string | null {
  if (rawUrl == null) {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  const serverOrigin = resolveServerOrigin(baseUrl);
  if (trimmed.startsWith(serverOrigin)) {
    const remainder = trimmed.slice(serverOrigin.length);
    if (hasServerAssetPrefix(remainder)) {
      return remainder;
    }
  }

  return trimmed;
}

export function sanitizeSafeMediaHref(
  rawUrl: string | null | undefined,
  baseUrl?: string,
): string | null {
  const resolved = resolveServerAssetUrl(rawUrl, baseUrl);
  if (!resolved) {
    return null;
  }
  if (resolved.startsWith('/') && !resolved.startsWith('//')) {
    try {
      const parsed = new URL(resolved, 'https://voxa.local');
      if (parsed.origin !== 'https://voxa.local') return null;
      return encodeURI(`${parsed.pathname}${parsed.search}`);
    } catch {
      return null;
    }
  }
  try {
    const parsed = new URL(resolved);
    if (parsed.username || parsed.password) {
      return null;
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return encodeURI(parsed.href);
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeSafeMediaSrc(
  rawUrl: string | null | undefined,
  baseUrl?: string,
): string | null {
  const resolved = resolveServerAssetUrl(rawUrl, baseUrl);
  if (!resolved) {
    return null;
  }
  if (resolved.startsWith('/') && !resolved.startsWith('//')) {
    try {
      const parsed = new URL(resolved, 'https://voxa.local');
      if (parsed.origin !== 'https://voxa.local') return null;
      return encodeURI(`${parsed.pathname}${parsed.search}`);
    } catch {
      return null;
    }
  }
  try {
    const parsed = new URL(resolved);
    if (parsed.username || parsed.password) {
      return null;
    }
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'blob:'
    ) {
      return encodeURI(parsed.href);
    }
  } catch {
    return null;
  }
  return null;
}

