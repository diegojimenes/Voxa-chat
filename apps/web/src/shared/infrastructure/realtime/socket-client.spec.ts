import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WsAck } from '@voxa/contracts';

type Handler = (...args: unknown[]) => void;

const mockHandlers = new Map<string, Set<Handler>>();
let nextAckResponse: WsAck<unknown> = { ok: true, data: undefined };

const fakeSocket = {
  connected: true,
  id: 'sock-1',
  on: vi.fn((event: string, handler: Handler) => {
    let set = mockHandlers.get(event);
    if (!set) {
      set = new Set<Handler>();
      mockHandlers.set(event, set);
    }
    set.add(handler);
  }),
  off: vi.fn((event: string, handler: Handler) => {
    mockHandlers.get(event)?.delete(handler);
  }),
  removeAllListeners: vi.fn(() => {
    mockHandlers.clear();
  }),
  disconnect: vi.fn(),
  timeout: vi.fn(() => ({
    emit: vi.fn(
      (
        _event: string,
        _payload: unknown,
        cb: (err: Error | null, response?: WsAck<unknown>) => void,
      ) => {
        cb(null, nextAckResponse);
      },
    ),
  })),
};

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => fakeSocket),
}));

import { SocketClient } from './socket-client';

function triggerServerEvent(event: string, payload: unknown) {
  const handlers = mockHandlers.get(event);
  if (!handlers) return;
  for (const handler of handlers) {
    handler(payload);
  }
}

describe('SocketClient', () => {
  beforeEach(() => {
    mockHandlers.clear();
    vi.clearAllMocks();
    nextAckResponse = { ok: true, data: undefined };
  });

  it('rewrites server asset URLs in .on() payloads and removes exact listener with .off()', () => {
    const client = new SocketClient('https://voxa.example');
    const received: unknown[] = [];
    const listener = (payload: unknown) => {
      received.push(payload);
    };

    client.on('message:new', listener);
    client.connect('jwt-1');

    triggerServerEvent('message:new', {
      author: { avatarUrl: '/api/v1/media/a1.png' },
      attachment: { url: '/api/v1/gifs/assets/g1.gif' },
      soundpad: '/api/v1/soundpad/effects/1/audio',
      music: '/api/v1/music/stream/2',
      sticker: '/api/v1/stickers/assets/s1.webp',
      external: 'https://media.giphy.com/cat.gif',
    });

    expect(received).toHaveLength(1);
    expect(received[0]).toEqual({
      author: { avatarUrl: 'https://voxa.example/api/v1/media/a1.png' },
      attachment: { url: 'https://voxa.example/api/v1/gifs/assets/g1.gif' },
      soundpad: 'https://voxa.example/api/v1/soundpad/effects/1/audio',
      music: 'https://voxa.example/api/v1/music/stream/2',
      sticker: 'https://voxa.example/api/v1/stickers/assets/s1.webp',
      external: 'https://media.giphy.com/cat.gif',
    });

    client.off('message:new', listener);
    triggerServerEvent('message:new', { author: { avatarUrl: '/api/v1/media/a2.png' } });
    expect(received).toHaveLength(1);
  });

  it('rewrites server asset URLs in .emitWithAck() response.data', async () => {
    const client = new SocketClient('https://voxa.example');
    client.connect('jwt-1');

    nextAckResponse = {
      ok: true,
      data: {
        streamUrl: '/api/v1/music/stream/track-1?token=abc',
        effectUrl: '/api/v1/soundpad/effects/e1/audio?token=xyz',
      },
    };

    const ack = await client.emitWithAck<{ streamUrl: string; effectUrl: string }>(
      'music:state',
      { channelId: 'ch-1' },
    );

    expect(ack.ok).toBe(true);
    if (ack.ok) {
      expect(ack.data).toEqual({
        streamUrl: 'https://voxa.example/api/v1/music/stream/track-1?token=abc',
        effectUrl: 'https://voxa.example/api/v1/soundpad/effects/e1/audio?token=xyz',
      });
    }
  });
});
