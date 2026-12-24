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

const MAX_IMAGE_DIMENSION = 8192;

function extractImageDimensions(
  buffer: Buffer,
  mimeType: ValidatedImageInfo['mimeType'],
): { width: number; height: number } | null {
  if (mimeType === 'image/png') {
    if (
      buffer.length >= 24 &&
      buffer.subarray(12, 16).toString('ascii') === 'IHDR'
    ) {
      return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
      };
    }
    return null;
  }

  if (mimeType === 'image/gif') {
    if (buffer.length >= 10) {
      return {
        width: buffer.readUInt16LE(6),
        height: buffer.readUInt16LE(8),
      };
    }
    return null;
  }

  if (mimeType === 'image/jpeg') {
    let offset = 2;
    while (offset + 4 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1]!;
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) continue;
      if (offset + 2 > buffer.length) break;
      const segLen = buffer.readUInt16BE(offset);
      if (segLen < 2) break;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (offset + 7 <= buffer.length) {
          return {
            height: buffer.readUInt16BE(offset + 3),
            width: buffer.readUInt16BE(offset + 5),
          };
        }
        break;
      }
      offset += segLen;
    }
    return null;
  }

  if (mimeType === 'image/webp' && buffer.length >= 30) {
    const chunk = buffer.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X') {
      const width = 1 + (buffer[24]! | (buffer[25]! << 8) | (buffer[26]! << 16));
      const height = 1 + (buffer[27]! | (buffer[28]! << 8) | (buffer[29]! << 16));
      return { width, height };
    }
    if (chunk === 'VP8 ' && buffer.length >= 30) {
      const width = buffer.readUInt16LE(26) & 0x3fff;
      const height = buffer.readUInt16LE(28) & 0x3fff;
      return { width, height };
    }
    if (chunk === 'VP8L' && buffer.length >= 25) {
      const bits = buffer.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width, height };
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

    if (purpose === 'feed' || purpose === 'avatar' || purpose === 'space') {
      if (detected.mimeType === 'image/gif') {
        throw new DomainError(
          'MEDIA_UNSUPPORTED_TYPE',
          purpose === 'avatar'
            ? 'Formato de imagem nao suportado para avatar. Envie apenas JPG, PNG ou WebP validos.'
            : 'Formato de imagem nao suportado no feed. Envie apenas JPG, PNG ou WebP validos.',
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

    const dims = extractImageDimensions(buffer, detected.mimeType);
    if (
      dims &&
      (dims.width <= 0 ||
        dims.height <= 0 ||
        dims.width > MAX_IMAGE_DIMENSION ||
        dims.height > MAX_IMAGE_DIMENSION)
    ) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `As dimensoes da imagem excedem o limite maximo de ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} pixels.`,
      );
    }

    return {
      mimeType: detected.mimeType,
      extension: detected.extension,
      sizeBytes: buffer.length,
    };
  }
}
