import type {
  StickerDto,
  StickerListResponseDto,
  StickerPackDto,
  StickerScope,
} from '@voxa/contracts';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { Sticker } from '../../domain/entities/sticker.entity';
import type { BuiltinStickerAssetsPort } from '../../domain/ports/builtin-sticker-assets.port';
import type { StickerRepository } from '../../domain/repositories/sticker.repository';

export function toStickerDto(
  sticker: Sticker,
  mediaAssets: MediaAssetReaderPort,
  builtinAssets: BuiltinStickerAssetsPort,
): StickerDto {
  const url = sticker.builtinAsset
    ? builtinAssets.getPublicUrl(sticker.builtinAsset)
    : mediaAssets.getPublicUrl(sticker.mediaKey ?? '');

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

export class ListStickersUseCase {
  constructor(
    private readonly stickers: StickerRepository,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly builtinAssets: BuiltinStickerAssetsPort,
  ) {}

  async execute(
    userId: string,
    scope: StickerScope = 'all',
  ): Promise<StickerListResponseDto> {
    const entities = await this.stickers.listForUser(userId, scope);
    const items = entities.map((sticker) =>
      toStickerDto(sticker, this.mediaAssets, this.builtinAssets),
    );

    const packsMap = new Map<string, StickerPackDto>();
    for (const item of items) {
      const key = `${item.isOfficial ? 'official' : 'custom'}:${item.packSlug}:${item.packName}`;
      let pack = packsMap.get(key);
      if (!pack) {
        pack = {
          slug: item.packSlug,
          name: item.packName,
          isOfficial: item.isOfficial,
          stickers: [],
        };
        packsMap.set(key, pack);
      }
      pack.stickers.push(item);
    }

    return {
      packs: Array.from(packsMap.values()),
      items,
    };
  }
}
