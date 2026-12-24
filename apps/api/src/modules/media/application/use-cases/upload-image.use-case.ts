import type { MediaPurpose, MediaUploadResponseDto } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { ClockPort } from '../../../../shared/domain/ports/clock.port';
import type { IdGeneratorPort } from '../../../../shared/domain/ports/id-generator.port';
import { MediaAsset } from '../../domain/entities/media-asset.entity';
import type { ImageValidatorPort } from '../../domain/ports/image-validator.port';
import type { MediaStoragePort } from '../../domain/ports/media-storage.port';
import type { MediaTokenPort } from '../../domain/ports/media-token.port';
import type { MediaAssetRepository } from '../../domain/repositories/media-asset.repository';

export interface UploadImageFileInput {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

function resolvePrefixByPurpose(purpose: MediaPurpose): string {
  switch (purpose) {
    case 'chat':
      return 'chat';
    case 'sticker':
      return 'stickers';
    case 'space':
      return 'spaces';
    case 'avatar':
      return 'avatars';
    case 'feed':
    default:
      return 'feed';
  }
}

export class UploadImageUseCase {
  constructor(
    private readonly mediaAssets: MediaAssetRepository,
    private readonly mediaStorage: MediaStoragePort,
    private readonly imageValidator: ImageValidatorPort,
    private readonly idGenerator: IdGeneratorPort,
    private readonly clock: ClockPort,
    private readonly mediaTokens?: MediaTokenPort,
  ) {}

  async execute(
    userId: string,
    file?: UploadImageFileInput,
    purpose: MediaPurpose = 'feed',
  ): Promise<MediaUploadResponseDto> {
    if (!file || !file.buffer) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Selecione uma imagem valida para enviar.',
      );
    }

    const validated = this.imageValidator.validate(file.buffer, purpose);
    const now = this.clock.now();
    const year = String(now.getUTCFullYear());
    const month = String(now.getUTCMonth() + 1).padStart(2, '0');
    const prefix = resolvePrefixByPurpose(purpose);
    const mediaKey = `${prefix}/${year}/${month}/${this.idGenerator.generate()}.${validated.extension}`;

    const asset = MediaAsset.create({
      mediaKey,
      ownerId: userId,
      purpose,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      createdAt: now.toISOString(),
    });

    await this.mediaStorage.save({
      key: mediaKey,
      buffer: file.buffer,
      mimeType: validated.mimeType,
    });

    try {
      await this.mediaAssets.save(asset);
    } catch (error) {
      await this.mediaStorage.delete(mediaKey).catch(() => undefined);
      throw error;
    }

    const baseUrl = this.mediaStorage.getPublicUrl(asset.mediaKey);
    const url = this.mediaTokens
      ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(this.mediaTokens.sign(asset.mediaKey).token)}`
      : baseUrl;

    return {
      mediaKey: asset.mediaKey,
      url,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      purpose: asset.purpose,
    };
  }
}
