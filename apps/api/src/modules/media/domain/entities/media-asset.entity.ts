import type { MediaPurpose } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import type { AllowedMediaMimeType } from '../ports/media-storage.port';

export const MAX_MEDIA_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_GIF_SIZE_BYTES = 8 * 1024 * 1024;
export const MAX_STICKER_SIZE_BYTES = 1 * 1024 * 1024;

export interface MediaAssetProps {
  mediaKey: string;
  ownerId: string;
  purpose: MediaPurpose;
  mimeType: AllowedMediaMimeType;
  sizeBytes: number;
  createdAt: string;
}

export class MediaAsset {
  private readonly props: MediaAssetProps;

  private constructor(props: MediaAssetProps) {
    this.props = props;
  }

  static create(props: MediaAssetProps): MediaAsset {
    if (!props.mediaKey || props.mediaKey.includes('..')) {
      throw new DomainError('VALIDATION_ERROR', 'Chave de midia invalida.');
    }

    if (props.sizeBytes <= 0) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'O arquivo de midia deve ter ao menos 1 byte.',
      );
    }

    if (props.purpose === 'sticker') {
      if (props.mimeType !== 'image/png' && props.mimeType !== 'image/webp') {
        throw new DomainError(
          'MEDIA_UNSUPPORTED_TYPE',
          'Figurinhas devem ser imagens PNG ou WebP validas.',
        );
      }
      if (props.sizeBytes > MAX_STICKER_SIZE_BYTES) {
        throw new DomainError(
          'MEDIA_TOO_LARGE',
          'A figurinha excede o limite maximo de 1 MB.',
        );
      }
    } else if (props.purpose === 'chat' && props.mimeType === 'image/gif') {
      if (props.sizeBytes > MAX_GIF_SIZE_BYTES) {
        throw new DomainError(
          'MEDIA_TOO_LARGE',
          'O GIF excede o limite maximo de 8 MB.',
        );
      }
    } else {
      if (props.mimeType === 'image/gif') {
        throw new DomainError(
          'MEDIA_UNSUPPORTED_TYPE',
          'GIF animado e permitido apenas no chat.',
        );
      }
      if (props.sizeBytes > MAX_MEDIA_SIZE_BYTES) {
        throw new DomainError(
          'MEDIA_TOO_LARGE',
          'A imagem deve ter entre 1 byte e 5 MB.',
        );
      }
    }

    return new MediaAsset(props);
  }

  static rehydrate(props: MediaAssetProps): MediaAsset {
    return new MediaAsset(props);
  }

  get mediaKey(): string {
    return this.props.mediaKey;
  }

  get ownerId(): string {
    return this.props.ownerId;
  }

  get purpose(): MediaPurpose {
    return this.props.purpose;
  }

  get mimeType(): AllowedMediaMimeType {
    return this.props.mimeType;
  }

  get sizeBytes(): number {
    return this.props.sizeBytes;
  }

  get createdAt(): string {
    return this.props.createdAt;
  }
}
