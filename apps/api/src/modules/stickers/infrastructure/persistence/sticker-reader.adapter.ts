import { Inject, Injectable } from '@nestjs/common';
import {
  MEDIA_ASSET_READER_PORT,
  type MediaAssetReaderPort,
} from '../../../media/domain/ports/media-asset-reader.port';
import {
  BUILTIN_STICKER_ASSETS_PORT,
  type BuiltinStickerAssetsPort,
} from '../../domain/ports/builtin-sticker-assets.port';
import type {
  StickerReaderPort,
  StickerView,
} from '../../domain/ports/sticker-reader.port';
import {
  STICKER_REPOSITORY,
  type StickerRepository,
} from '../../domain/repositories/sticker.repository';

@Injectable()
export class StickerReaderAdapter implements StickerReaderPort {
  constructor(
    @Inject(STICKER_REPOSITORY) private readonly stickers: StickerRepository,
    @Inject(MEDIA_ASSET_READER_PORT)
    private readonly mediaAssets: MediaAssetReaderPort,
    @Inject(BUILTIN_STICKER_ASSETS_PORT)
    private readonly builtinAssets: BuiltinStickerAssetsPort,
  ) {}

  async findById(stickerId: string): Promise<StickerView | null> {
    const sticker = await this.stickers.findById(stickerId);
    if (!sticker) {
      return null;
    }

    const url = sticker.builtinAsset
      ? this.builtinAssets.getPublicUrl(sticker.builtinAsset)
      : this.mediaAssets.getPublicUrl(sticker.mediaKey ?? '');

    return {
      id: sticker.id,
      packSlug: sticker.packSlug,
      packName: sticker.packName,
      label: sticker.label,
      url,
      mediaKey: sticker.mediaKey,
      ownerId: sticker.ownerId,
      isOfficial: sticker.isOfficial,
      createdAt: sticker.createdAt,
    };
  }
}
