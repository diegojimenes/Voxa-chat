import { isBlockedHostname } from '../../domain/value-objects/link-embed';
import { isBlockedIp } from './ip-blocklist';

export interface ParsedHtmlMetadata {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntitiesOnce(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (lower.startsWith('#')) {
      const code = parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return NAMED_ENTITIES[lower] ?? full;
  });
}

export function sanitizeMetaText(raw: string | null | undefined, maxLength: number): string | null {
  if (!raw) return null;
  const noTags = raw.replace(/<[^>]*>/g, ' ');
  const decoded = decodeHtmlEntitiesOnce(noTags).replace(/\s+/g, ' ').trim();
  if (!decoded) return null;
  return decoded.length > maxLength ? decoded.slice(0, maxLength).trim() : decoded;
}

export function sanitizeMetaImageUrl(raw: string | null | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const trimmed = decodeHtmlEntitiesOnce(raw).trim();
  if (!trimmed || trimmed.length > 2048) return null;
  let resolved: URL;
  try {
    resolved = new URL(trimmed, baseUrl);
  } catch {
    return null;
  }
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    return null;
  }
  if (resolved.username || resolved.password) {
    return null;
  }
  if (isBlockedHostname(resolved.hostname)) {
    return null;
  }
  // If hostname is an IP literal, verify it is not private/reserved
  const cleanHost = resolved.hostname.replace(/^\[|\]$/g, '');
  if (/^[\d.]+$/.test(cleanHost) || cleanHost.includes(':')) {
    if (isBlockedIp(cleanHost)) {
      return null;
    }
  }
  return resolved.toString();
}

function parseMetaTags(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const metaTagRe = /<meta\s+(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
  const attrRe = /([a-zA-Z0-9:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = metaTagRe.exec(html)) !== null) {
    const tag = tagMatch[0];
    let key: string | null = null;
    let content: string | null = null;

    attrRe.lastIndex = 0;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRe.exec(tag)) !== null) {
      const attrName = (attrMatch[1] ?? '').toLowerCase();
      const attrVal = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
      if (attrName === 'property' || attrName === 'name') {
        key = attrVal.trim().toLowerCase();
      } else if (attrName === 'content') {
        content = attrVal;
      }
    }

    if (key && content !== null && !map.has(key)) {
      map.set(key, content);
    }
  }
  return map;
}

export function parseHtmlMetadata(html: string, baseUrl: string): ParsedHtmlMetadata {
  const metas = parseMetaTags(html);

  const titleTagMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const rawTitle =
    metas.get('og:title') ??
    metas.get('twitter:title') ??
    titleTagMatch?.[1] ??
    null;

  const rawDescription =
    metas.get('og:description') ??
    metas.get('twitter:description') ??
    metas.get('description') ??
    null;

  const rawImage =
    metas.get('og:image') ??
    metas.get('og:image:secure_url') ??
    metas.get('twitter:image') ??
    metas.get('twitter:image:src') ??
    null;

  const rawSiteName = metas.get('og:site_name') ?? null;

  return {
    title: sanitizeMetaText(rawTitle, 160),
    description: sanitizeMetaText(rawDescription, 280),
    imageUrl: sanitizeMetaImageUrl(rawImage, baseUrl),
    siteName: sanitizeMetaText(rawSiteName, 60),
  };
}
