import type { GifItemDto } from '@voxa/contracts';
import type {
  GifProviderPort,
  GifProviderSearchResult,
} from '../../domain/ports/gif-provider.port';
import {
  LOCAL_GIF_CATALOG,
  normalizeGifSearchText,
  type LocalGifCatalogEntry,
} from '../catalog/local-gif-catalog';
import { isAllowedGifUrl } from './gif-url-whitelist';

function mapEntry(entry: LocalGifCatalogEntry): GifItemDto {
  const url = `/api/v1/gifs/assets/${entry.filename}`;
  return {
    id: entry.id,
    title: entry.title,
    url,
    previewUrl: url,
    width: entry.width,
    height: entry.height,
    provider: 'local',
  };
}

export class LocalCatalogGifProvider implements GifProviderPort {
  async search(query: string, limit: number): Promise<GifProviderSearchResult> {
    const normalized = normalizeGifSearchText(query);

    const matched = !normalized
      ? [...LOCAL_GIF_CATALOG].sort((a, b) => a.trendingRank - b.trendingRank)
      : LOCAL_GIF_CATALOG.filter((entry) => {
          const titleNorm = normalizeGifSearchText(entry.title);
          if (titleNorm.includes(normalized)) {
            return true;
          }
          return entry.tags.some((tag) =>
            normalizeGifSearchText(tag).includes(normalized),
          );
        }).sort((a, b) => a.trendingRank - b.trendingRank);

    return {
      provider: 'local',
      items: matched.slice(0, limit).map(mapEntry),
    };
  }

  isAllowedGifUrl(url: string): boolean {
    return isAllowedGifUrl(url);
  }
}
