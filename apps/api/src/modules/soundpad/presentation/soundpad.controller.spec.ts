import { Readable } from 'node:stream';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { TokenServicePort } from '../../auth/domain/ports/token-service.port';
import type { DeleteSoundpadSoundUseCase } from '../application/use-cases/delete-soundpad-sound.use-case';
import type { GetBuiltinSoundpadAssetUseCase } from '../application/use-cases/get-builtin-soundpad-asset.use-case';
import type { ListSoundpadSoundsUseCase } from '../application/use-cases/list-soundpad-sounds.use-case';
import type { StreamSoundpadAudioUseCase } from '../application/use-cases/stream-soundpad-audio.use-case';
import type { UploadSoundpadSoundUseCase } from '../application/use-cases/upload-soundpad-sound.use-case';
import { SoundpadController } from './soundpad.controller';

function createMockResponse() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  const res = {
    status: vi.fn((code: number) => {
      statusCode = code;
      return res;
    }),
    setHeader: vi.fn((name: string, value: string) => {
      headers.set(name.toLowerCase(), value);
    }),
    on: vi.fn(),
  } as unknown as Response;

  return { res, headers, getStatus: () => statusCode };
}

describe('SoundpadController', () => {
  it('sets Cross-Origin-Resource-Policy: cross-origin on streamed soundpad audio', async () => {
    const soundId = '11111111-1111-4111-8111-111111111111';
    const { res, headers, getStatus } = createMockResponse();
    const req = { headers: {} } as Request;

    const streamAudio = {
      resolveForStream: vi.fn().mockResolvedValue({
        soundId,
        storageKey: 'sound-1.mp3',
        mimeType: 'audio/mpeg',
        sizeBytes: 16,
        extension: 'mp3',
      }),
      openStream: vi.fn().mockResolvedValue(Readable.from(Buffer.alloc(16, 1))),
    } as unknown as StreamSoundpadAudioUseCase;

    const tokenService = {
      verify: vi.fn().mockResolvedValue(null),
    } as unknown as TokenServicePort;

    const controller = new SoundpadController(
      {} as ListSoundpadSoundsUseCase,
      {} as UploadSoundpadSoundUseCase,
      {} as DeleteSoundpadSoundUseCase,
      streamAudio,
      {} as GetBuiltinSoundpadAssetUseCase,
      tokenService,
    );

    await controller.stream(soundId, 'signed.token', req, res);

    expect(getStatus()).toBe(200);
    expect(headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('referrer-policy')).toBe('no-referrer');
    expect(headers.get('cache-control')).toBe('private, no-store');
  });

  it('sets Cross-Origin-Resource-Policy: cross-origin on builtin soundpad assets', async () => {
    const { res, headers, getStatus } = createMockResponse();
    const req = { headers: {} } as Request;

    const getBuiltinAsset = {
      stat: vi.fn().mockResolvedValue({
        filename: 'airhorn.wav',
        mimeType: 'audio/wav',
        sizeBytes: 32,
      }),
      openStream: vi.fn().mockResolvedValue(Readable.from(Buffer.alloc(32, 2))),
    } as unknown as GetBuiltinSoundpadAssetUseCase;

    const controller = new SoundpadController(
      {} as ListSoundpadSoundsUseCase,
      {} as UploadSoundpadSoundUseCase,
      {} as DeleteSoundpadSoundUseCase,
      {} as StreamSoundpadAudioUseCase,
      getBuiltinAsset,
      {} as TokenServicePort,
    );

    await controller.serveAsset('airhorn.wav', req, res);

    expect(getStatus()).toBe(200);
    expect(headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('referrer-policy')).toBe('no-referrer');
    expect(headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });
});
