import {
  MAX_STICKER_SIZE_BYTES,
  type CreateStickerRequestDto,
  type CreateStickerResponseDto,
} from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import { Sticker } from '../../domain/entities/sticker.entity';
import type { BuiltinStickerAssetsPort } from '../../domain/ports/builtin-sticker-assets.port';
import type { StickerRepository } from '../../domain/repositories/sticker.repository';
import { toStickerDto } from './list-stickers.use-case';

export class CreateStickerUseCase {
  constructor(
    private readonly stickers: StickerRepository,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly builtinAssets: BuiltinStickerAssetsPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(
    userId: string,
    input: CreateStickerRequestDto,
  ): Promise<CreateStickerResponseDto> {
    const asset = await this.mediaAssets.findByKey(input.mediaKey);
    if (!asset) {
      throw new DomainError(
        'MEDIA_NOT_FOUND',
        'Imagem de figurinha nao encontrada.',
      );
    }

    if (asset.ownerId !== userId) {
      throw new DomainError(
        'FORBIDDEN',
        'Voce nao pode criar uma figurinha usando midia enviada por outro usuario.',
      );
    }

    if (asset.mimeType !== 'image/png' && asset.mimeType !== 'image/webp') {
      throw new DomainError(
        'MEDIA_UNSUPPORTED_TYPE',
        'Figurinhas devem ser imagens PNG ou WebP validas.',
      );
    }

    if (asset.sizeBytes > MAX_STICKER_SIZE_BYTES) {
      throw new DomainError(
        'MEDIA_TOO_LARGE',
        'A figurinha excede o limite maximo de 1 MB.',
      );
    }

    const sticker = Sticker.createCustom({
      id: this.idGenerator.generate(),
      ownerId: userId,
      mediaKey: asset.mediaKey,
      label: input.label,
      packName: input.packName,
      nowIso: this.clock.nowIso(),
    });

    await this.stickers.save(sticker);

    return {
      sticker: toStickerDto(sticker, this.mediaAssets, this.builtinAssets),
    };
  }
}
