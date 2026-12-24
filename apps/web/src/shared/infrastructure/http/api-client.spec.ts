import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from './api-client';

describe('ApiClient', () => {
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

    vi.unstubAllGlobals();
  });
});
