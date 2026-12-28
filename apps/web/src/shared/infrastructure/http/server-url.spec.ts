import { describe, expect, it } from 'vitest';
import {
  SERVER_ASSET_PREFIXES,
  resolveServerAssetUrl,
  resolveServerMediaUrls,
  resolveServerOrigin,
  toServerRelativeAssetPath,
} from './server-url';

describe('server-url helpers', () => {
  it('resolves origin for absolute and relative baseUrl without throwing', () => {
    expect(resolveServerOrigin('https://voxa.example/api/v1')).toBe('https://voxa.example');
    expect(resolveServerOrigin('http://localhost:3101/api/v1')).toBe('http://localhost:3101');
    expect(resolveServerOrigin('/api/v1')).toBe(window.location.origin);
  });

  it('prefixes all 5 server asset paths and leaves external/blob/data URLs intact', () => {
    const base = 'https://voxa.example/api/v1';
    for (const prefix of SERVER_ASSET_PREFIXES) {
      expect(resolveServerAssetUrl(`${prefix}item.png`, base)).toBe(
        `https://voxa.example${prefix}item.png`,
      );
    }

    expect(resolveServerAssetUrl('https://media.giphy.com/cat.gif', base)).toBe(
      'https://media.giphy.com/cat.gif',
    );
    expect(resolveServerAssetUrl('http://cdn.example/a.png', base)).toBe('http://cdn.example/a.png');
    expect(resolveServerAssetUrl('blob:https://voxa.example/1234', base)).toBe(
      'blob:https://voxa.example/1234',
    );
    expect(resolveServerAssetUrl('data:image/png;base64,abc', base)).toBe(
      'data:image/png;base64,abc',
    );
    expect(resolveServerAssetUrl('/other/path.png', base)).toBe('/other/path.png');
    expect(resolveServerAssetUrl(null, base)).toBeNull();
    expect(resolveServerAssetUrl(undefined, base)).toBeNull();
  });

  it('recursively rewrites nested objects and arrays in resolveServerMediaUrls', () => {
    const payload = {
      avatarUrl: '/api/v1/media/u1.png',
      attachments: [
        { url: '/api/v1/gifs/assets/g1.gif', external: 'https://media.giphy.com/g2.gif' },
        { url: '/api/v1/stickers/assets/s1.webp' },
      ],
      soundpad: { audioUrl: '/api/v1/soundpad/effects/1/audio?token=abc' },
      music: { streamUrl: '/api/v1/music/stream/1?token=xyz' },
      count: 42,
    };

    const resolved = resolveServerMediaUrls(payload, 'https://voxa.example');
    expect(resolved).toEqual({
      avatarUrl: 'https://voxa.example/api/v1/media/u1.png',
      attachments: [
        {
          url: 'https://voxa.example/api/v1/gifs/assets/g1.gif',
          external: 'https://media.giphy.com/g2.gif',
        },
        { url: 'https://voxa.example/api/v1/stickers/assets/s1.webp' },
      ],
      soundpad: { audioUrl: 'https://voxa.example/api/v1/soundpad/effects/1/audio?token=abc' },
      music: { streamUrl: 'https://voxa.example/api/v1/music/stream/1?token=xyz' },
      count: 42,
    });
  });

  it('normalizes same-origin server asset URLs back to relative paths and preserves external URLs', () => {
    const base = 'https://voxa.example/api/v1';
    expect(toServerRelativeAssetPath('https://voxa.example/api/v1/gifs/assets/hi.gif', base)).toBe(
      '/api/v1/gifs/assets/hi.gif',
    );
    expect(toServerRelativeAssetPath('https://voxa.example/api/v1/media/avatar.webp', base)).toBe(
      '/api/v1/media/avatar.webp',
    );
    expect(toServerRelativeAssetPath('/api/v1/media/avatar.webp', base)).toBe(
      '/api/v1/media/avatar.webp',
    );
    expect(toServerRelativeAssetPath('https://other.example/api/v1/media/a.png', base)).toBe(
      'https://other.example/api/v1/media/a.png',
    );
    expect(toServerRelativeAssetPath('   ', base)).toBeNull();
    expect(toServerRelativeAssetPath(null, base)).toBeNull();
  });
});
