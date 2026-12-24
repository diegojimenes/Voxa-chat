import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../../../shared/infrastructure/config/env.config';
import type {
  GifProviderPort,
  GifProviderSearchResult,
} from '../../domain/ports/gif-provider.port';
import { isAllowedGifUrl } from './gif-url-whitelist';
import { GiphyGifProvider } from './giphy-gif.provider';
import { LocalCatalogGifProvider } from './local-catalog-gif.provider';
import { TenorGifProvider } from './tenor-gif.provider';

@Injectable()
export class CompositeGifProvider implements GifProviderPort {
  private readonly logger = new Logger(CompositeGifProvider.name);
  private readonly localProvider = new LocalCatalogGifProvider();
  private readonly externalProvider: GifProviderPort | null;
  private readonly allowFallback: boolean;

  constructor(@Inject(ENV_CONFIG) env: EnvConfig) {
    const mode = env.GIF_PROVIDER;
    const tenorKey = env.TENOR_API_KEY.trim();
    const giphyKey = env.GIPHY_API_KEY.trim();
    const timeout = env.GIF_EXTERNAL_TIMEOUT_MS;

    if (mode === 'local') {
      this.externalProvider = null;
      this.allowFallback = true;
    } else if (mode === 'tenor') {
      this.externalProvider = tenorKey
        ? new TenorGifProvider(tenorKey, timeout)
        : null;
      this.allowFallback = true;
    } else if (mode === 'giphy') {
      this.externalProvider = giphyKey
        ? new GiphyGifProvider(giphyKey, timeout)
        : null;
      this.allowFallback = true;
    } else {
      // auto
      if (tenorKey) {
        this.externalProvider = new TenorGifProvider(tenorKey, timeout);
      } else if (giphyKey) {
        this.externalProvider = new GiphyGifProvider(giphyKey, timeout);
      } else {
        this.externalProvider = null;
      }
      this.allowFallback = true;
    }
  }

  async search(query: string, limit: number): Promise<GifProviderSearchResult> {
    if (!this.externalProvider) {
      return this.localProvider.search(query, limit);
    }

    try {
      return await this.externalProvider.search(query, limit);
    } catch (error) {
      this.logger.warn(
        `External GIF provider failed; falling back to local catalog: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      if (this.allowFallback) {
        return this.localProvider.search(query, limit);
      }
      throw error;
    }
  }

  isAllowedGifUrl(url: string): boolean {
    return isAllowedGifUrl(url);
  }
}
