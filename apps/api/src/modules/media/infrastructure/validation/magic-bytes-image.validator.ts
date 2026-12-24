import { Injectable } from '@nestjs/common';
import type { MediaPurpose } from '@voxa/contracts';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import {
  MAX_GIF_SIZE_BYTES,
  MAX_MEDIA_SIZE_BYTES,
  MAX_STICKER_SIZE_BYTES,
} from '../../domain/entities/media-asset.entity';
import type {
  ImageValidatorPort,
  ValidatedImageInfo,
} from '../../domain/ports/image-validator.port';

function detectByMagicBytes(
  buffer: Buffer,
): Pick<ValidatedImageInfo, 'mimeType' | 'extension'> | null {
  // JPEG: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  // GIF: GIF87a or GIF89a
  if (buffer.length >= 6) {
    const header = buffer.subarray(0, 6).toString('ascii');
    if (header === 'GIF87a' || header === 'GIF89a') {
      return { mimeType: 'image/gif', extension: 'gif' };
    }
  }

  return null;
}

@Injectable()
export class MagicBytesImageValidator implements ImageValidatorPort {
  validate(buffer: Buffer, purpose: MediaPurpose = 'feed'): ValidatedImageInfo {
    if (!buffer || buffer.length === 0) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'O arquivo de imagem esta vazio (0 bytes).',
      );
    }

    const detected = detectByMagicBytes(buffer);
    if (!detected) {
      throw new DomainError(
        'MEDIA_UNSUPPORTED_TYPE',
        'Formato de midia nao suportado. Envie apenas JPG, PNG, WebP ou GIF validos.',
      );
    }

    if (purpose === 'feed') {
      if (detected.mimeType === 'image/gif') {
        throw new DomainError(
          'MEDIA_UNSUPPORTED_TYPE',
          'Formato de imagem nao suportado no feed. Envie apenas JPG, PNG ou WebP validos.',
        );
      }
      if (buffer.length > MAX_MEDIA_SIZE_BYTES) {
        throw new DomainError(
          'MEDIA_TOO_LARGE',
          'A imagem excede o limite maximo de 5 MB.',
        );
      }
    } else if (purpose === 'sticker') {
      if (
        detected.mimeType !== 'image/png' &&
        detected.mimeType !== 'image/webp'
      ) {
        throw new DomainError(
          'MEDIA_UNSUPPORTED_TYPE',
          'Formato nao suportado para figurinha. Envie apenas PNG ou WebP validos.',
        );
      }
      if (buffer.length > MAX_STICKER_SIZE_BYTES) {
        throw new DomainError(
          'MEDIA_TOO_LARGE',
          'A figurinha excede o limite maximo de 1 MB.',
        );
      }
    } else {
      // purpose === 'chat'
      if (detected.mimeType === 'image/gif') {
        if (buffer.length > MAX_GIF_SIZE_BYTES) {
          throw new DomainError(
            'MEDIA_TOO_LARGE',
            'O GIF excede o limite maximo de 8 MB.',
          );
        }
      } else if (buffer.length > MAX_MEDIA_SIZE_BYTES) {
        throw new DomainError(
          'MEDIA_TOO_LARGE',
          'A imagem excede o limite maximo de 5 MB.',
        );
      }
    }

    return {
      mimeType: detected.mimeType,
      extension: detected.extension,
      sizeBytes: buffer.length,
    };
  }
}
