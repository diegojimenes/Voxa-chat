import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type { MusicPlaybackMode } from '../../domain/entities/music-room';
import {
  isValidYouTubeVideoId,
  sanitizeMusicText,
  thumbnailUrlFor,
} from '../../domain/value-objects/youtube-video';
import type {
  MusicCandidate,
  MusicDownloadInput,
  MusicDownloadOutput,
  MusicProviderPort,
  MusicTrackInspection,
} from '../../domain/ports/music-provider.port';
import { YtDlpMusicProvider } from './yt-dlp-music.provider';

const FETCH_TIMEOUT_MS = 5_000;
const OEMBED_TIMEOUT_MS = 5_000;
const MAX_YOUTUBE_HTML_BYTES = 2 * 1024 * 1024;
const MAX_OEMBED_BYTES = 64 * 1024;
const SEARCH_CACHE_TTL_MS = 60_000;
const INSPECT_CACHE_TTL_MS = 15 * 60_000;
const MAX_SEARCH_CACHE_ENTRIES = 100;
const MAX_INSPECT_CACHE_ENTRIES = 500;
const YT_HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
} as const;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

function extractAssignedJson(html: string, marker: string): unknown | null {
  const startIdx = html.indexOf(marker);
  if (startIdx < 0) return null;
  const braceStart = html.indexOf('{', startIdx + marker.length);
  if (braceStart < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = braceStart; i < html.length; i++) {
    const ch = html[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(braceStart, i + 1)) as unknown;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function readRunsText(node: unknown): string {
  if (typeof node !== 'object' || node === null) return '';
  const rec = node as { simpleText?: unknown; runs?: unknown };
  if (typeof rec.simpleText === 'string') return rec.simpleText;
  if (Array.isArray(rec.runs)) {
    return rec.runs
      .map((r) => (typeof r === 'object' && r !== null && typeof (r as { text?: unknown }).text === 'string'
        ? (r as { text: string }).text
        : ''))
      .join('');
  }
  return '';
}

function parseDurationText(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d{1,2}(?::\d{2}){1,2}$/.test(trimmed)) return 0;
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isInteger(n) || n < 0)) return 0;
  if (parts.length === 2) {
    return parts[0]! * 60 + parts[1]!;
  }
  if (parts.length === 3) {
    return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  }
  return 0;
}

function collectVideoRenderers(node: unknown, out: Array<Record<string, unknown>>, limit: number): void {
  if (out.length >= limit || typeof node !== 'object' || node === null) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, out, limit);
      if (out.length >= limit) return;
    }
    return;
  }
  const rec = node as Record<string, unknown>;
  if (typeof rec.videoRenderer === 'object' && rec.videoRenderer !== null) {
    out.push(rec.videoRenderer as Record<string, unknown>);
    if (out.length >= limit) return;
  }
  for (const val of Object.values(rec)) {
    if (typeof val === 'object' && val !== null) {
      collectVideoRenderers(val, out, limit);
      if (out.length >= limit) return;
    }
  }
}

function isAllowedYouTubeUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return parsed.protocol === 'https:' && (host === 'youtube.com' || host.endsWith('.youtube.com'));
  } catch {
    return false;
  }
}

function resolveSafeThumbnailUrl(rawUrl: unknown, trackId: string): string {
  if (typeof rawUrl === 'string' && rawUrl.trim().length > 0) {
    try {
      const parsed = new URL(rawUrl.trim());
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol === 'https:' &&
        (host === 'i.ytimg.com' || host.endsWith('.ytimg.com'))
      ) {
        return parsed.toString();
      }
    } catch {
      // Fallback below.
    }
  }
  return thumbnailUrlFor(trackId);
}

async function readTextLimited(response: Response, maxBytes: number): Promise<string | null> {
  if (response.url && !isAllowedYouTubeUrl(response.url)) {
    return null;
  }
  const contentLength = Number(response.headers?.get?.('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return null;
  }
  if (!response.body) {
    const text = await response.text();
    return Buffer.byteLength(text, 'utf8') <= maxBytes ? text : null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

function createCombinedSignal(outer: AbortSignal, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (outer.aborted) {
    controller.abort();
  } else {
    outer.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      outer.removeEventListener('abort', onAbort);
    },
  };
}

@Injectable()
export class FastYouTubeMetadataMusicProvider implements MusicProviderPort {
  private readonly logger = new Logger(FastYouTubeMetadataMusicProvider.name);
  private readonly searchCache = new Map<string, CacheEntry<MusicCandidate[]>>();
  private readonly inspectCache = new Map<string, CacheEntry<MusicTrackInspection>>();

  constructor(
    @Inject(YtDlpMusicProvider)
    private readonly fallback: YtDlpMusicProvider,
    @Optional()
    @Inject(ENV_CONFIG)
    private readonly env?: EnvConfig,
  ) {}

  private get playbackMode(): MusicPlaybackMode {
    return this.env?.MUSIC_PLAYBACK_MODE ?? 'client_sync';
  }

  async search(
    query: string,
    options: { limit: number; signal: AbortSignal },
  ): Promise<MusicCandidate[]> {
    const cacheKey = `${options.limit}:${query.trim().toLowerCase()}`;
    const cached = this.getFromCache(this.searchCache, cacheKey);
    if (cached) {
      this.cacheSearchCandidates(cached);
      return cached;
    }

    const fastResults = await this.tryFastSearch(query, options.limit, options.signal);
    if (fastResults && fastResults.length > 0) {
      this.setInCache(this.searchCache, cacheKey, fastResults, SEARCH_CACHE_TTL_MS, MAX_SEARCH_CACHE_ENTRIES);
      this.cacheSearchCandidates(fastResults);
      return fastResults;
    }

    const fallbackResults = await this.fallback.search(query, options);
    if (fallbackResults.length > 0) {
      this.setInCache(this.searchCache, cacheKey, fallbackResults, SEARCH_CACHE_TTL_MS, MAX_SEARCH_CACHE_ENTRIES);
      this.cacheSearchCandidates(fallbackResults);
    }
    return fallbackResults;
  }

  async inspect(
    trackId: string,
    options: { signal: AbortSignal },
  ): Promise<MusicTrackInspection> {
    const cached = this.getFromCache(this.inspectCache, trackId);
    if (cached) {
      return cached;
    }

    const fastInspection = await this.tryFastInspect(trackId, options.signal);
    if (fastInspection) {
      if (fastInspection.isAvailable) {
        this.setInCache(this.inspectCache, trackId, fastInspection, INSPECT_CACHE_TTL_MS, MAX_INSPECT_CACHE_ENTRIES);
      }
      return fastInspection;
    }

    if (this.playbackMode === 'client_sync') {
      const oembedInspection = await this.tryOEmbedInspect(trackId, options.signal);
      if (oembedInspection) {
        if (oembedInspection.isAvailable) {
          this.setInCache(
            this.inspectCache,
            trackId,
            oembedInspection,
            INSPECT_CACHE_TTL_MS,
            MAX_INSPECT_CACHE_ENTRIES,
          );
        }
        return oembedInspection;
      }
    }

    try {
      const fallbackInspection = await this.fallback.inspect(trackId, options);
      if (fallbackInspection.isAvailable) {
        this.setInCache(
          this.inspectCache,
          trackId,
          fallbackInspection,
          INSPECT_CACHE_TTL_MS,
          MAX_INSPECT_CACHE_ENTRIES,
        );
      }
      return fallbackInspection;
    } catch (error) {
      if (
        this.playbackMode === 'server_stream' &&
        error instanceof DomainError &&
        error.code === 'MUSIC_PROVIDER_UNAVAILABLE'
      ) {
        const oembedInspection = await this.tryOEmbedInspect(trackId, options.signal);
        if (oembedInspection) {
          return oembedInspection;
        }
      }
      throw error;
    }
  }

  downloadAudio(input: MusicDownloadInput): Promise<MusicDownloadOutput> {
    return this.fallback.downloadAudio(input);
  }

  private cacheSearchCandidates(candidates: MusicCandidate[]): void {
    for (const item of candidates) {
      if (item.durationSec <= 0) {
        continue;
      }
      const inspection: MusicTrackInspection = {
        trackId: item.trackId,
        title: item.title,
        channelName: item.channelName,
        durationSec: item.durationSec,
        thumbnailUrl: item.thumbnailUrl,
        isLive: false,
        isAvailable: true,
        canonicalUrl: `https://www.youtube.com/watch?v=${item.trackId}`,
      };
      this.setInCache(
        this.inspectCache,
        item.trackId,
        inspection,
        INSPECT_CACHE_TTL_MS,
        MAX_INSPECT_CACHE_ENTRIES,
      );
    }
  }

  private async tryFastSearch(
    query: string,
    limit: number,
    outerSignal: AbortSignal,
  ): Promise<MusicCandidate[] | null> {
    if (outerSignal.aborted) return null;
    const { signal, cleanup } = createCombinedSignal(outerSignal, FETCH_TIMEOUT_MS);
    try {
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pt&gl=BR`;
      const response = await fetch(url, { headers: YT_HEADERS, signal });
      if (!response?.ok) return null;
      const html = await readTextLimited(response, MAX_YOUTUBE_HTML_BYTES);
      if (!html) return null;
      const data = extractAssignedJson(html, 'var ytInitialData =');
      if (!data) return null;

      const renderers: Array<Record<string, unknown>> = [];
      collectVideoRenderers(data, renderers, limit * 2);

      const seen = new Set<string>();
      const candidates: MusicCandidate[] = [];
      for (const r of renderers) {
        const videoId = r.videoId;
        if (!isValidYouTubeVideoId(videoId) || seen.has(videoId)) {
          continue;
        }
        seen.add(videoId);

        const title = sanitizeMusicText(readRunsText(r.title), 300, 'Sem título');
        const channelName = sanitizeMusicText(
          readRunsText(r.ownerText) || readRunsText(r.longBylineText) || readRunsText(r.shortBylineText),
          200,
          'YouTube',
        );
        const durationSec = parseDurationText(readRunsText(r.lengthText));

        candidates.push({
          trackId: videoId,
          title,
          channelName,
          durationSec,
          thumbnailUrl: thumbnailUrlFor(videoId),
        });
        if (candidates.length >= limit) {
          break;
        }
      }
      return candidates.length > 0 ? candidates : null;
    } catch {
      this.logger.debug('Fast YouTube search failed; falling back to yt-dlp');
      return null;
    } finally {
      cleanup();
    }
  }

  private async tryFastInspect(
    trackId: string,
    outerSignal: AbortSignal,
  ): Promise<MusicTrackInspection | null> {
    if (outerSignal.aborted) return null;
    const canonicalUrl = `https://www.youtube.com/watch?v=${trackId}`;
    const { signal, cleanup } = createCombinedSignal(outerSignal, FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(`${canonicalUrl}&hl=pt&gl=BR`, {
        headers: YT_HEADERS,
        signal,
      });
      if (!response?.ok) return null;
      const html = await readTextLimited(response, MAX_YOUTUBE_HTML_BYTES);
      if (!html) return null;
      const player = extractAssignedJson(html, 'var ytInitialPlayerResponse =');
      if (typeof player !== 'object' || player === null || Array.isArray(player)) {
        return null;
      }

      const rec = player as {
        playabilityStatus?: { status?: unknown };
        videoDetails?: {
          videoId?: unknown;
          title?: unknown;
          author?: unknown;
          lengthSeconds?: unknown;
          isLiveContent?: unknown;
          isLive?: unknown;
        };
      };

      const status = rec.playabilityStatus?.status;
      const details = rec.videoDetails;
      if (!details || details.videoId !== trackId) {
        return null;
      }

      // If YouTube asks for login/bot check, let oEmbed or yt-dlp handle it.
      if (status === 'LOGIN_REQUIRED') {
        return null;
      }

      const isAvailable = status === 'OK';
      const durationNum = Number(details.lengthSeconds ?? 0);
      const durationSec = Number.isFinite(durationNum) && durationNum > 0 ? Math.floor(durationNum) : 0;
      const isLive = details.isLive === true || (details.isLiveContent === true && durationSec === 0);

      return {
        trackId,
        title: sanitizeMusicText(details.title, 300, 'Sem título'),
        channelName: sanitizeMusicText(details.author, 200, 'YouTube'),
        durationSec,
        thumbnailUrl: thumbnailUrlFor(trackId),
        isLive,
        isAvailable,
        canonicalUrl,
      };
    } catch {
      this.logger.debug(`Fast YouTube inspect failed for ${trackId}; trying fallback`);
      return null;
    } finally {
      cleanup();
    }
  }

  private async tryOEmbedInspect(
    trackId: string,
    outerSignal: AbortSignal,
  ): Promise<MusicTrackInspection | null> {
    if (outerSignal.aborted) return null;
    const canonicalUrl = `https://www.youtube.com/watch?v=${trackId}`;
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const { signal, cleanup } = createCombinedSignal(outerSignal, OEMBED_TIMEOUT_MS);
    try {
      const response = await fetch(oembedUrl, {
        headers: { accept: 'application/json' },
        signal,
      });
      if (!response) return null;
      if (response.status === 404 || response.status === 401 || response.status === 403) {
        return {
          trackId,
          title: 'Sem título',
          channelName: 'YouTube',
          durationSec: 0,
          thumbnailUrl: thumbnailUrlFor(trackId),
          isLive: false,
          isAvailable: false,
          canonicalUrl,
        };
      }
      if (!response.ok) return null;
      const body = await readTextLimited(response, MAX_OEMBED_BYTES);
      if (!body) return null;
      const parsed = JSON.parse(body) as {
        title?: unknown;
        author_name?: unknown;
        thumbnail_url?: unknown;
      };
      if (typeof parsed !== 'object' || parsed === null) {
        return null;
      }
      return {
        trackId,
        title: sanitizeMusicText(parsed.title, 300, `YouTube Video (${trackId})`),
        channelName: sanitizeMusicText(parsed.author_name, 200, 'YouTube'),
        durationSec: 0,
        thumbnailUrl: resolveSafeThumbnailUrl(parsed.thumbnail_url, trackId),
        isLive: false,
        isAvailable: true,
        canonicalUrl,
      };
    } catch {
      this.logger.debug(`YouTube oEmbed inspect failed for ${trackId}`);
      return null;
    } finally {
      cleanup();
    }
  }

  private getFromCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
    const entry = map.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      map.delete(key);
      return null;
    }
    return entry.value;
  }

  private setInCache<T>(
    map: Map<string, CacheEntry<T>>,
    key: string,
    value: T,
    ttlMs: number,
    maxSize: number,
  ): void {
    if (map.size >= maxSize) {
      const oldestKey = map.keys().next().value;
      if (typeof oldestKey === 'string') {
        map.delete(oldestKey);
      }
    }
    map.set(key, { value, expiresAt: Date.now() + ttlMs });
  }
}