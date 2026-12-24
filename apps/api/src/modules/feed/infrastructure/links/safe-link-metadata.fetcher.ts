import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { Inject, Injectable } from '@nestjs/common';
import type { PostEmbedDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type { FeedLinkPreviewPort } from '../../domain/ports/link-preview.port';
import {
  detectLinkEmbed,
  parseAndValidatePublicUrl,
} from '../../domain/value-objects/link-embed';
import {
  parseHtmlMetadata,
  sanitizeMetaImageUrl,
  sanitizeMetaText,
} from './html-metadata.parser';
import { InMemoryLinkPreviewCache } from './in-memory-link-preview.cache';
import { isBlockedIp } from './ip-blocklist';

const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

interface ResolvedIpTarget {
  address: string;
  family: 4 | 6;
}

interface SafeHttpResponse {
  finalUrl: string;
  contentType: string;
  body: string;
}

export type DnsLookupFn = (
  hostname: string,
) => Promise<Array<{ address: string; family: number }>>;

@Injectable()
export class SafeLinkMetadataFetcher implements FeedLinkPreviewPort {
  private readonly timeoutMs: number;
  private readonly maxBytes: number;
  private readonly lookupFn: DnsLookupFn;

  constructor(
    @Inject(ENV_CONFIG) env: EnvConfig,
    @Inject(InMemoryLinkPreviewCache)
    private readonly cache: InMemoryLinkPreviewCache,
  ) {
    this.timeoutMs = env.FEED_LINK_PREVIEW_TIMEOUT_MS;
    this.maxBytes = env.FEED_LINK_PREVIEW_MAX_BYTES;
    this.lookupFn = (hostname) => dns.lookup(hostname, { all: true });
  }

  async resolve(
    rawUrl: string,
    options?: { strict?: boolean },
  ): Promise<PostEmbedDto | null> {
    const strict = options?.strict ?? true;
    const parsedUrl = parseAndValidatePublicUrl(rawUrl);
    const detected = detectLinkEmbed(parsedUrl);
    const cacheKey = detected.canonicalUrl;

    const cached = this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    // Validate host IP even before oEmbed/HTML fetch to block SSRF immediately
    await this.resolveAndValidateHost(parsedUrl.hostname);

    let embed: PostEmbedDto | null = null;
    if (detected.provider === 'youtube' && detected.videoId) {
      embed = await this.resolveYouTube(detected.canonicalUrl, detected.videoId, detected.embedUrl!);
    } else if (detected.provider === 'spotify' && detected.embedUrl) {
      embed = await this.resolveSpotify(detected.canonicalUrl, detected.embedUrl);
    } else {
      const genericProvider: 'reddit' | 'link' =
        detected.provider === 'reddit' ? 'reddit' : 'link';
      embed = await this.resolveGenericHtml(detected.canonicalUrl, genericProvider, strict);
    }

    if (embed) {
      this.cache.set(cacheKey, embed);
    }
    return embed;
  }

  private async resolveYouTube(
    canonicalUrl: string,
    videoId: string,
    embedUrl: string,
  ): Promise<PostEmbedDto> {
    const fallback: PostEmbedDto = {
      provider: 'youtube',
      url: canonicalUrl,
      title: 'Vídeo do YouTube',
      description: null,
      imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      siteName: 'YouTube',
      videoId,
      embedUrl,
    };

    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
      const res = await this.fetchSafe(oembedUrl);
      if (res.contentType.includes('application/json')) {
        const json = JSON.parse(res.body) as Record<string, unknown>;
        return {
          provider: 'youtube',
          url: canonicalUrl,
          title: sanitizeMetaText(typeof json.title === 'string' ? json.title : null, 160) ?? fallback.title,
          description: sanitizeMetaText(
            typeof json.author_name === 'string' ? json.author_name : null,
            280,
          ),
          imageUrl:
            sanitizeMetaImageUrl(
              typeof json.thumbnail_url === 'string' ? json.thumbnail_url : null,
              canonicalUrl,
            ) ?? fallback.imageUrl,
          siteName: 'YouTube',
          videoId,
          embedUrl,
        };
      }
    } catch {
      // Fallback to minimal canonical YouTube embed card
    }
    return fallback;
  }

  private async resolveSpotify(
    canonicalUrl: string,
    embedUrl: string,
  ): Promise<PostEmbedDto> {
    const fallback: PostEmbedDto = {
      provider: 'spotify',
      url: canonicalUrl,
      title: 'Spotify',
      description: null,
      imageUrl: null,
      siteName: 'Spotify',
      videoId: null,
      embedUrl,
    };

    try {
      const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`;
      const res = await this.fetchSafe(oembedUrl);
      if (res.contentType.includes('application/json')) {
        const json = JSON.parse(res.body) as Record<string, unknown>;
        return {
          provider: 'spotify',
          url: canonicalUrl,
          title: sanitizeMetaText(typeof json.title === 'string' ? json.title : null, 160) ?? fallback.title,
          description: sanitizeMetaText(
            typeof json.provider_name === 'string' ? json.provider_name : null,
            280,
          ),
          imageUrl: sanitizeMetaImageUrl(
            typeof json.thumbnail_url === 'string' ? json.thumbnail_url : null,
            canonicalUrl,
          ),
          siteName: 'Spotify',
          videoId: null,
          embedUrl,
        };
      }
    } catch {
      // Fallback to minimal canonical Spotify embed card
    }
    return fallback;
  }

  private async resolveGenericHtml(
    canonicalUrl: string,
    provider: 'reddit' | 'link',
    strict: boolean,
  ): Promise<PostEmbedDto | null> {
    try {
      const res = await this.fetchSafe(canonicalUrl);
      const parsed = parseHtmlMetadata(res.body, res.finalUrl);
      const finalHost = new URL(res.finalUrl).hostname.replace(/^www\./, '');
      return {
        provider,
        url: res.finalUrl,
        title: parsed.title ?? finalHost,
        description: parsed.description,
        imageUrl: parsed.imageUrl,
        siteName: parsed.siteName ?? (provider === 'reddit' ? 'Reddit' : finalHost),
        videoId: null,
        embedUrl: null,
      };
    } catch (error) {
      if (error instanceof DomainError && error.code === 'INVALID_EMBED_URL') {
        if (strict) throw error;
        return null;
      }
      if (strict) {
        throw new DomainError(
          'LINK_PREVIEW_UNAVAILABLE',
          'Não foi possível obter a prévia deste link no momento.',
        );
      }
      return null;
    }
  }

  private async resolveAndValidateHost(hostname: string): Promise<ResolvedIpTarget> {
    const cleanHost = hostname.replace(/^\[|\]$/g, '');
    const literalFamily = isIP(cleanHost);
    if (literalFamily === 4 || literalFamily === 6) {
      if (isBlockedIp(cleanHost)) {
        throw new DomainError(
          'INVALID_EMBED_URL',
          'Este endereço não é permitido para prévia de link.',
        );
      }
      return { address: cleanHost, family: literalFamily };
    }

    let records: Array<{ address: string; family: number }>;
    try {
      records = await this.lookupFn(cleanHost);
    } catch {
      throw new DomainError(
        'LINK_PREVIEW_UNAVAILABLE',
        'Não foi possível resolver o domínio deste link.',
      );
    }

    if (!records || records.length === 0) {
      throw new DomainError(
        'LINK_PREVIEW_UNAVAILABLE',
        'Não foi possível resolver o domínio deste link.',
      );
    }

    for (const record of records) {
      if (isBlockedIp(record.address)) {
        throw new DomainError(
          'INVALID_EMBED_URL',
          'Este endereço não é permitido para prévia de link.',
        );
      }
    }

    const first = records[0]!;
    return {
      address: first.address,
      family: first.family === 6 ? 6 : 4,
    };
  }

  private async fetchSafe(startUrl: string): Promise<SafeHttpResponse> {
    let currentUrl = startUrl;
    const deadlineMs = Date.now() + this.timeoutMs;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs <= 0) {
        throw new DomainError('LINK_PREVIEW_UNAVAILABLE', 'Tempo esgotado ao carregar o link.');
      }

      const parsed = parseAndValidatePublicUrl(currentUrl);
      const pinned = await this.resolveAndValidateHost(parsed.hostname);
      const response = await this.singlePinnedRequest(parsed, pinned, remainingMs);

      if (REDIRECT_STATUSES.has(response.statusCode) && response.location) {
        if (hop === MAX_REDIRECTS) {
          throw new DomainError(
            'LINK_PREVIEW_UNAVAILABLE',
            'Muitos redirecionamentos ao carregar a prévia do link.',
          );
        }
        currentUrl = new URL(response.location, parsed.toString()).toString();
        continue;
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw new DomainError(
          'LINK_PREVIEW_UNAVAILABLE',
          'O site não respondeu com uma prévia válida.',
        );
      }

      const ct = response.contentType.toLowerCase();
      if (
        !ct.includes('text/html') &&
        !ct.includes('application/xhtml+xml') &&
        !ct.includes('application/json')
      ) {
        throw new DomainError(
          'LINK_PREVIEW_UNAVAILABLE',
          'Tipo de conteúdo não suportado para prévia de link.',
        );
      }

      return {
        finalUrl: parsed.toString(),
        contentType: ct,
        body: response.body,
      };
    }

    throw new DomainError(
      'LINK_PREVIEW_UNAVAILABLE',
      'Não foi possível carregar a prévia deste link.',
    );
  }

  private singlePinnedRequest(
    url: URL,
    pinned: ResolvedIpTarget,
    timeoutMs: number,
  ): Promise<{
    statusCode: number;
    contentType: string;
    location?: string;
    body: string;
  }> {
    return new Promise((resolve, reject) => {
      const isHttps = url.protocol === 'https:';
      const client = isHttps ? https : http;
      let settled = false;
      let reqRef: http.ClientRequest | null = null;
      let resRef: http.IncomingMessage | null = null;

      const finish = (err?: Error, res?: { statusCode: number; contentType: string; location?: string; body: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimeout);
        if (err) reject(err);
        else if (res) resolve(res);
      };

      // Hard deadline timer to defeat slow-loris / tarpit responses (SEC-09)
      const hardTimeout = setTimeout(() => {
        reqRef?.destroy();
        resRef?.destroy();
        finish(
          new DomainError('LINK_PREVIEW_UNAVAILABLE', 'Tempo esgotado ao carregar o link.'),
        );
      }, Math.max(100, timeoutMs));
      hardTimeout.unref?.();

      const req = client.request(
        {
          protocol: url.protocol,
          hostname: url.hostname,
          port: url.port ? Number(url.port) : isHttps ? 443 : 80,
          path: `${url.pathname}${url.search}`,
          method: 'GET',
          headers: {
            'User-Agent': 'VoxaLinkPreview/1.0 (+https://voxa.local)',
            Accept: 'text/html,application/xhtml+xml,application/json;q=0.9',
            'Accept-Encoding': 'identity',
          },
          timeout: timeoutMs,
          ...(isHttps ? { servername: url.hostname } : {}),
          lookup: (_host, opts, cb) => {
            if (typeof opts === 'object' && opts !== null && 'all' in opts && opts.all) {
              cb(null, [{ address: pinned.address, family: pinned.family }]);
            } else {
              cb(null, pinned.address, pinned.family);
            }
          },
        },
        (res) => {
          resRef = res;
          const statusCode = res.statusCode ?? 0;
          const contentType = String(res.headers['content-type'] ?? '');
          const location =
            typeof res.headers.location === 'string' ? res.headers.location : undefined;

          if (REDIRECT_STATUSES.has(statusCode) && location) {
            res.resume();
            finish(undefined, { statusCode, contentType, location, body: '' });
            return;
          }

          const chunks: Buffer[] = [];
          let totalBytes = 0;

          res.on('data', (chunk: Buffer) => {
            totalBytes += chunk.length;
            if (totalBytes > this.maxBytes) {
              req.destroy();
              res.destroy();
              finish(
                new DomainError(
                  'LINK_PREVIEW_UNAVAILABLE',
                  'Página excede o limite de tamanho para prévia.',
                ),
              );
              return;
            }
            chunks.push(chunk);
          });

          res.on('end', () => {
            finish(undefined, {
              statusCode,
              contentType,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });

          res.on('error', (err) => finish(err));
        },
      );

      reqRef = req;
      req.on('timeout', () => {
        req.destroy();
        finish(
          new DomainError('LINK_PREVIEW_UNAVAILABLE', 'Tempo esgotado ao carregar o link.'),
        );
      });
      req.on('error', (err) => finish(err));
      req.end();
    });
  }
}
