import { describe, expect, it } from 'vitest';
import {
  detectLinkEmbed,
  extractFirstUrlFromText,
  parseAndValidatePublicUrl,
} from './link-embed';

describe('LinkEmbed value object', () => {
  it('detects YouTube (nocookie), Spotify, Reddit and generic links', () => {
    const yt = detectLinkEmbed(
      parseAndValidatePublicUrl('https://youtu.be/dQw4w9WgXcQ?si=abc'),
    );
    expect(yt).toEqual({
      provider: 'youtube',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      videoId: 'dQw4w9WgXcQ',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    });

    const sp = detectLinkEmbed(
      parseAndValidatePublicUrl(
        'https://open.spotify.com/intl-pt/track/4cOdK2wGLETKBW3PvgPWqT?si=123',
      ),
    );
    expect(sp).toEqual({
      provider: 'spotify',
      canonicalUrl: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
      videoId: null,
      embedUrl: 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT',
    });

    const reddit = detectLinkEmbed(
      parseAndValidatePublicUrl('https://www.reddit.com/r/typescript/comments/abc123/post'),
    );
    expect(reddit.provider).toBe('reddit');
    expect(reddit.embedUrl).toBeNull();

    const blog = detectLinkEmbed(parseAndValidatePublicUrl('https://example.com/artigo'));
    expect(blog.provider).toBe('link');
    expect(blog.embedUrl).toBeNull();
  });

  it('rejects non-http(s), embedded credentials, non-standard ports and local hostnames', () => {
    for (const bad of [
      'ftp://example.com/file',
      'javascript:alert(1)',
      'https://user:pass@example.com',
      'https://example.com:8443/path',
      'http://localhost/admin',
      'http://api.localhost/test',
      'http://service.internal/secret',
      'http://printer.local/',
      'http://0.0.0.0/',
      'http://[::1]/',
    ]) {
      expect(() => parseAndValidatePublicUrl(bad), bad).toThrow();
    }
  });

  it('extracts first URL from text stripping trailing punctuation', () => {
    expect(extractFirstUrlFromText('Olha isso: https://youtu.be/dQw4w9WgXcQ!')).toBe(
      'https://youtu.be/dQw4w9WgXcQ',
    );
    expect(extractFirstUrlFromText('Sem links aqui')).toBeNull();
  });
});
