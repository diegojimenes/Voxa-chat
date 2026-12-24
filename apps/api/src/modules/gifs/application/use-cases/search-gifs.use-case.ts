import type { GifSearchResponseDto } from '@voxa/contracts';
import type { GifProviderPort } from '../../domain/ports/gif-provider.port';

export class SearchGifsUseCase {
  constructor(private readonly gifProvider: GifProviderPort) {}

  async execute(query = '', limit = 20): Promise<GifSearchResponseDto> {
    const cleanQuery = query.trim();
    const safeLimit = Math.min(Math.max(limit, 1), 30);
    const result = await this.gifProvider.search(cleanQuery, safeLimit);

    return {
      provider: result.provider,
      query: cleanQuery,
      items: result.items.slice(0, safeLimit),
    };
  }
}
