import type { GifItemDto } from '@voxa/contracts';
import type {
  GifProviderPort,
  GifProviderSearchResult,
} from '../../domain/ports/gif-provider.port';
import { isAllowedGifUrl } from './gif-url-whitelist';

interface GiphyImageVariant {
  url?: string;
  width?: string;
  height?: string;
}

interface GiphyResultItem {
  id?: string;
  title?: string;
  images?: {
    downsized_medium?: GiphyImageVariant;
    original?: GiphyImageVariant;
    fixed_width?: GiphyImageVariant;
  };
}

interface GiphyApiResponse {
  data?: GiphyResultItem[];
}

export class GiphyGifProvider implements GifProviderPort {
  constructor(
    private readonly apiKey: string,
    private readonly timeoutMs: number,
  ) {}

  async search(query: string, limit: number): Promise<GifProviderSearchResult> {
    const endpoint = query
      ? 'https://api.giphy.com/v1/gifs/search'
      : 'https://api.giphy.com/v1/gifs/trending';

    const params = new URLSearchParams({
      api_key: this.apiKey,
      limit: String(limit),
      rating: 'pg-13',
      lang: 'pt',
    });
    if (query) {
      params.set('q', query);
    }

    const res = await fetch(`${endpoint}?${params.toString()}`, {
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      throw new Error(`GIPHY API returned HTTP ${res.status}`);
    }

    const json = (await res.json()) as GiphyApiResponse;
    const items: GifItemDto[] = [];

    for (const entry of json.data ?? []) {
      const full = entry.images?.downsized_medium ?? entry.images?.original;
      const preview = entry.images?.fixed_width ?? full;
      if (!entry.id || !full?.url || !preview?.url) {
        continue;
      }
      if (!isAllowedGifUrl(full.url) || !isAllowedGifUrl(preview.url)) {
        continue;
      }
      const width = Number.parseInt(full.width ?? '320', 10) || 320;
      const height = Number.parseInt(full.height ?? '240', 10) || 240;
      items.push({
        id: entry.id,
        title: (entry.title || 'GIF').trim().slice(0, 120) || 'GIF',
        url: full.url,
        previewUrl: preview.url,
        width: width > 0 ? width : 320,
        height: height > 0 ? height : 240,
        provider: 'giphy',
      });
    }

    return { provider: 'giphy', items };
  }

  isAllowedGifUrl(url: string): boolean {
    return isAllowedGifUrl(url);
  }
}
