import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type {
  BuiltinStickerAssetsPort,
  BuiltinStickerAssetStream,
} from '../../domain/ports/builtin-sticker-assets.port';

export class GetBuiltinStickerAssetUseCase {
  constructor(private readonly builtinAssets: BuiltinStickerAssetsPort) {}

  async execute(filename: string): Promise<BuiltinStickerAssetStream> {
    const asset = await this.builtinAssets.getAsset(filename);
    if (!asset) {
      throw new DomainError('MEDIA_NOT_FOUND', 'Figurinha oficial nao encontrada.');
    }
    return asset;
  }
}
