import { Readable } from 'node:stream';
import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { GetLocalGifAssetUseCase } from '../application/use-cases/get-local-gif-asset.use-case';
import type { SearchGifsUseCase } from '../application/use-cases/search-gifs.use-case';
import { GifsController } from './gifs.controller';

describe('GifsController', () => {
  it('serves local GIF assets with Cross-Origin-Resource-Policy: cross-origin and hardened headers', async () => {
    const headers = new Map<string, string>();
    const res = {
      setHeader: vi.fn((name: string, value: string) => {
        headers.set(name.toLowerCase(), value);
      }),
    } as unknown as Response;

    const getLocalGifAsset = {
      execute: vi.fn().mockResolvedValue({
        mimeType: 'image/gif',
        sizeBytes: 12,
        stream: Readable.from(Buffer.from('GIF89a123456')),
      }),
    } as unknown as GetLocalGifAssetUseCase;

    const controller = new GifsController(
      {} as SearchGifsUseCase,
      getLocalGifAsset,
    );

    await controller.serveLocalAsset('party-parrot.gif', res);

    expect(headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('referrer-policy')).toBe('no-referrer');
  });
});
