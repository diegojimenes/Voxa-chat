import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from './api-client';

describe('ApiClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('attaches Bearer token and maps structured backend error envelopes to ApiError', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'VOICE_ROOM_FULL',
              message: 'Sala cheia.',
              details: { maxParticipants: 10 },
            },
          }),
          {
            status: 409,
            headers: { 'content-type': 'application/json' },
          },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const client = new ApiClient('http://localhost:3001/api/v1');
    client.setAccessToken('jwt-token-123');

    const ok = await client.get<{ status: string }>('/health');
    expect(ok.status).toBe('ok');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3001/api/v1/health',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer jwt-token-123',
        }),
      }),
    );

    await expect(client.post('/voice/join')).rejects.toMatchObject({
      status: 409,
      code: 'VOICE_ROOM_FULL',
      message: 'Sala cheia.',
    });
    expect(new ApiError(401, 'UNAUTHORIZED', 'Sem acesso').code).toBe('UNAUTHORIZED');
  });

  it('resolves all 5 server asset prefixes for cross-origin API responses', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          media: '/api/v1/media/photo.webp',
          sticker: '/api/v1/stickers/assets/s1.png',
          gif: '/api/v1/gifs/assets/g1.gif',
          soundpad: '/api/v1/soundpad/effects/e1/audio?token=t1',
          music: '/api/v1/music/stream/m1?token=t2',
          external: 'https://media.giphy.com/g.gif',
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new ApiClient('https://api.voxa.example/api/v1');
    const data = await client.get<Record<string, string>>('/assets');

    expect(data).toEqual({
      media: 'https://api.voxa.example/api/v1/media/photo.webp',
      sticker: 'https://api.voxa.example/api/v1/stickers/assets/s1.png',
      gif: 'https://api.voxa.example/api/v1/gifs/assets/g1.gif',
      soundpad: 'https://api.voxa.example/api/v1/soundpad/effects/e1/audio?token=t1',
      music: 'https://api.voxa.example/api/v1/music/stream/m1?token=t2',
      external: 'https://media.giphy.com/g.gif',
    });
  });

  it('handles relative /api/v1 baseUrl without throwing', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          avatarUrl: '/api/v1/media/me.png',
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new ApiClient('/api/v1');
    const data = await client.get<{ avatarUrl: string }>('/users/me');

    expect(data.avatarUrl).toBe(`${window.location.origin}/api/v1/media/me.png`);
  });
});
