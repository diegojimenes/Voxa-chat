import { describe, expect, it } from 'vitest';
import {
  MAX_GIF_SIZE_BYTES,
  MAX_MEDIA_SIZE_BYTES,
  MAX_STICKER_SIZE_BYTES,
} from '../../domain/entities/media-asset.entity';
import { MagicBytesImageValidator } from './magic-bytes-image.validator';

describe('MagicBytesImageValidator', () => {
  const validator = new MagicBytesImageValidator();

  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const webp = Buffer.from('RIFF1234WEBPvp8 ', 'ascii');
  const gif87a = Buffer.from('GIF87a\x01\x00\x01\x00', 'ascii');
  const gif89a = Buffer.from('GIF89a\x01\x00\x01\x00', 'ascii');

  it('accepts valid JPEG, PNG and WebP magic bytes for feed and chat', () => {
    expect(validator.validate(jpeg).mimeType).toBe('image/jpeg');
    expect(validator.validate(png).mimeType).toBe('image/png');
    expect(validator.validate(webp).mimeType).toBe('image/webp');
    expect(validator.validate(jpeg, 'chat').mimeType).toBe('image/jpeg');
  });

  it('accepts GIF87a and GIF89a only for chat up to 8 MB and rejects in feed/sticker', () => {
    expect(validator.validate(gif87a, 'chat')).toEqual({
      mimeType: 'image/gif',
      extension: 'gif',
      sizeBytes: gif87a.length,
    });
    expect(validator.validate(gif89a, 'chat').mimeType).toBe('image/gif');

    expect(() => validator.validate(gif89a, 'feed')).toThrowError(/nao suportado/i);
    expect(() => validator.validate(gif89a, 'sticker')).toThrowError(/PNG ou WebP/i);

    const oversizedGif = Buffer.alloc(MAX_GIF_SIZE_BYTES + 1);
    oversizedGif.write('GIF89a', 0, 'ascii');
    expect(() => validator.validate(oversizedGif, 'chat')).toThrowError(/8 MB/i);
  });

  it('enforces sticker purpose: PNG/WebP only and max 1 MB', () => {
    expect(validator.validate(png, 'sticker').mimeType).toBe('image/png');
    expect(validator.validate(webp, 'sticker').mimeType).toBe('image/webp');
    expect(() => validator.validate(jpeg, 'sticker')).toThrowError(/PNG ou WebP/i);

    const oversizedSticker = Buffer.alloc(MAX_STICKER_SIZE_BYTES + 1);
    png.copy(oversizedSticker, 0);
    expect(() => validator.validate(oversizedSticker, 'sticker')).toThrowError(/1 MB/i);
  });

  it('rejects 0-byte buffers, >5MB images, SVG/HTML and spoofed .exe bytes', () => {
    expect(() => validator.validate(Buffer.alloc(0))).toThrowError();

    const oversized = Buffer.alloc(MAX_MEDIA_SIZE_BYTES + 1);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    expect(() => validator.validate(oversized)).toThrowError(/5 MB/i);
    expect(() => validator.validate(oversized, 'chat')).toThrowError(/5 MB/i);

    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');
    expect(() => validator.validate(svg, 'chat')).toThrowError(/nao suportado/i);

    const exeSpoof = Buffer.from('MZ  This is an exe disguised as jpg', 'ascii');
    expect(() => validator.validate(exeSpoof)).toThrowError(/nao suportado/i);
  });
});
