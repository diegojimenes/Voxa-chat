import type { GifItemDto, GifProviderType } from '@voxa/contracts';

export const GIF_PROVIDER_PORT = Symbol('GIF_PROVIDER_PORT');

export interface GifProviderSearchResult {
  provider: GifProviderType;
  items: GifItemDto[];
}

export interface GifProviderPort {
  search(query: string, limit: number): Promise<GifProviderSearchResult>;
  isAllowedGifUrl(url: string): boolean;
}
