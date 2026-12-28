import type { GifItemDto } from '@voxa/contracts';
import type {
  GifProviderPort,
  GifProviderSearchResult,
} from '../../domain/ports/gif-provider.port';
import { isAllowedGifUrl } from './gif-url-whitelist';

interface TenorMediaFormat {
  url?: string;
  dims?: [number, number];
}

interface TenorResultItem {
  id?: string;
  content_description?: string;
  title?: string;
  media_formats?: {
    gif?: TenorMediaFormat;
    tinygif?: TenorMediaFormat;
  };
}

interface TenorApiResponse {
  results?: TenorResultItem[];
}

export class TenorGifProvider implements GifProviderPort {
  constructor(
    private readonly apiKey: string,
    private readonly timeoutMs: number,
  ) {}

  async search(query: string, limit: number): Promise<GifProviderSearchResult> {
    const endpoint = query
      ? 'https://tenor.googleapis.com/v2/search'
      : 'https://tenor.googleapis.com/v2/featured';

    const params = new URLSearchParams({
      key: this.apiKey,
      client_key: 'voxa',
      limit: String(limit),
      media_filter: 'gif,tinygif',
      contentfilter: 'medium',
    });
    if (query) {
      params.set('q', query);
    }

    const res = await fetch(`${endpoint}?${params.toString()}`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      throw new Error(`Tenor API returned HTTP ${res.status}`);
    }

    const json = (await res.json()) as TenorApiResponse;
    const items: GifItemDto[] = [];

    for (const entry of json.results ?? []) {
      const full = entry.media_formats?.gif;
      const preview = entry.media_formats?.tinygif ?? full;
      if (!entry.id || !full?.url || !preview?.url) {
        continue;
      }
      if (!isAllowedGifUrl(full.url) || !isAllowedGifUrl(preview.url)) {
        continue;
      }
      const width = full.dims?.[0] && full.dims[0] > 0 ? full.dims[0] : 320;
      const height = full.dims?.[1] && full.dims[1] > 0 ? full.dims[1] : 240;
      items.push({
        id: entry.id,
        title: (entry.content_description || entry.title || 'GIF').trim().slice(0, 120) || 'GIF',
        url: full.url,
        previewUrl: preview.url,
        width,
        height,
        provider: 'tenor',
      });
    }

    return { provider: 'tenor', items };
  }

  isAllowedGifUrl(url: string): boolean {
    return isAllowedGifUrl(url);
  }
}
