import { describe, expect, it } from 'vitest';
import {
  isAllowedExternalGifUrl,
  isAllowedGifUrl,
  isAllowedLocalGifUrl,
} from './gif-url-whitelist';

describe('gif-url-whitelist', () => {
  it('allows GIPHY shards and Tenor hosts over HTTPS', () => {
    const validUrls = [
      'https://media.giphy.com/media/abc123/giphy.gif',
      'https://media0.giphy.com/media/abc123/giphy.gif',
      'https://media4.giphy.com/media/abc123/giphy.gif',
      'https://media12.giphy.com/media/abc123/giphy.gif',
      'https://i.giphy.com/media/abc123/giphy.gif',
      'https://media.tenor.com/abc123/tenor.gif',
      'https://c.tenor.com/abc123/tenor.gif',
    ];

    for (const url of validUrls) {
      expect(isAllowedExternalGifUrl(url)).toBe(true);
      expect(isAllowedGifUrl(url)).toBe(true);
    }
  });

  it('rejects non-HTTPS URLs, embedded credentials, and spoofed hosts', () => {
    const invalidUrls = [
      'http://media.giphy.com/media/abc123/giphy.gif',
      'http://media.tenor.com/abc123/tenor.gif',
      'https://user:pass@media.giphy.com/media/abc123/giphy.gif',
      'https://user@media0.giphy.com/media/abc123/giphy.gif',
      'https://media.giphy.com.evil.com/media/abc123/giphy.gif',
      'https://evilgiphy.com/media/abc123/giphy.gif',
      'https://evil.media.giphy.com/media/abc123/giphy.gif',
      'https://media-1.giphy.com/media/abc123/giphy.gif',
      'https://media0.giphy.com:8443/media/abc123/giphy.gif',
      'https://media999.giphy.com/media/abc123/giphy.gif',
      'https://not-tenor.com/abc123/tenor.gif',
      'javascript:alert(1)',
      'not a url',
    ];

    for (const url of invalidUrls) {
      expect(isAllowedExternalGifUrl(url)).toBe(false);
      expect(isAllowedGifUrl(url)).toBe(false);
    }
  });

  it('rejects local traversal paths', () => {
    expect(isAllowedLocalGifUrl('/api/v1/gifs/assets/../secret.gif')).toBe(false);
    expect(isAllowedLocalGifUrl('/api/v1/gifs/assets/nonexistent.gif')).toBe(false);
  });
});
