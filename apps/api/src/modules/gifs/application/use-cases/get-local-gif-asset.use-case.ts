import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type {
  LocalGifAssetsPort,
  LocalGifAssetStream,
} from '../../domain/ports/local-gif-assets.port';

export class GetLocalGifAssetUseCase {
  constructor(private readonly localGifAssets: LocalGifAssetsPort) {}

  async execute(filename: string): Promise<LocalGifAssetStream> {
    const asset = await this.localGifAssets.getAsset(filename);
    if (!asset) {
      throw new DomainError('MEDIA_NOT_FOUND', 'GIF nao encontrado.');
    }
    return asset;
  }
}
