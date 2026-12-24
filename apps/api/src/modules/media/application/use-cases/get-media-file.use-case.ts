import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type {
  MediaStoragePort,
  StoredMediaStream,
} from '../../domain/ports/media-storage.port';
import type { MediaAssetRepository } from '../../domain/repositories/media-asset.repository';

export class GetMediaFileUseCase {
  constructor(
    private readonly mediaAssets: MediaAssetRepository,
    private readonly mediaStorage: MediaStoragePort,
  ) {}

  async execute(rawKey: string): Promise<StoredMediaStream> {
    const key = rawKey.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!key || key.includes('..')) {
      throw new DomainError('MEDIA_NOT_FOUND', 'Midia nao encontrada.');
    }

    const asset = await this.mediaAssets.findByKey(key);
    if (!asset) {
      throw new DomainError('MEDIA_NOT_FOUND', 'Midia nao encontrada.');
    }

    const stored = await this.mediaStorage.get(key);
    if (!stored) {
      throw new DomainError('MEDIA_NOT_FOUND', 'Arquivo de midia nao encontrado.');
    }

    return {
      stream: stored.stream,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
    };
  }
}
