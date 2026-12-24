import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { MediaAssetReaderPort } from '../../../media/domain/ports/media-asset-reader.port';
import type { MediaStoragePort } from '../../../media/domain/ports/media-storage.port';
import type { StickerRepository } from '../../domain/repositories/sticker.repository';

export class DeleteStickerUseCase {
  constructor(
    private readonly stickers: StickerRepository,
    private readonly mediaAssets: MediaAssetReaderPort,
    private readonly mediaStorage: MediaStoragePort,
  ) {}

  async execute(userId: string, stickerId: string): Promise<void> {
    const sticker = await this.stickers.findById(stickerId);
    if (!sticker) {
      throw new DomainError('STICKER_NOT_FOUND', 'Figurinha nao encontrada.');
    }

    if (sticker.isOfficial || sticker.ownerId !== userId) {
      throw new DomainError(
        'FORBIDDEN',
        'Apenas o autor pode excluir esta figurinha.',
      );
    }

    await this.stickers.deleteById(sticker.id);

    if (sticker.mediaKey) {
      const stillReferenced = await this.mediaAssets.isReferenced(
        sticker.mediaKey,
      );
      if (!stillReferenced) {
        await this.mediaAssets
          .deleteAssetRecord(sticker.mediaKey)
          .catch(() => undefined);
        await this.mediaStorage
          .delete(sticker.mediaKey)
          .catch(() => undefined);
      }
    }
  }
}
