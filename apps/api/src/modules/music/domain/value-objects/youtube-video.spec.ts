import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../../shared/domain/errors/domain.error';
import {
  canonicalYouTubeUrl,
  isValidYouTubeVideoId,
  parseTrackId,
  parseYouTubeUrl,
  sanitizeMusicText,
} from './youtube-video';

const ID = 'dQw4w9WgXcQ';

describe('Strict YouTube URL parser', () => {
  it.each([
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=x`,
    `https://www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/watch?v=${ID}&t=30s`,
    `https://m.youtube.com/shorts/${ID}`,
    `https://music.youtube.com/watch?v=${ID}`,
    `https://youtube.com/live/${ID}`,
    `http://youtube.com/watch?v=${ID}`,
    `  https://www.youtube.com/watch?v=${ID}&list=PL123  `,
  ])('accepts %s and rebuilds canonical URL', (raw) => {
    const parsed = parseYouTubeUrl(raw);
    expect(parsed.trackId).toBe(ID);
    expect(parsed.canonicalUrl).toBe(`https://www.youtube.com/watch?v=${ID}`);
    expect(parsed.thumbnailUrl).toBe(`https://i.ytimg.com/vi/${ID}/mqdefault.jpg`);
  });

  it.each([
    `http://evil.com/watch?v=${ID}`,
    `https://youtube.com.evil.com/watch?v=${ID}`,
    `https://user:pass@youtube.com/watch?v=${ID}`,
    `https://youtube.com:8443/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}X`,
    `https://youtube.com/watch?v=${ID}&v=outro`,
    `https://youtube.com/watch?list=PL123`,
    `https://youtube.com./watch?v=${ID}`,
    `ftp://youtube.com/watch?v=${ID}`,
    `youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}/extra`,
    `https://www.youtube.com/watch?v=${ID.slice(0, 10)}`,
    `https://www.youtube.com/shorts/${ID}/extra`,
    `https://www.youtube.com/watch?v=../../../etc/passwd`,
    '',
    'x'.repeat(513),
  ])('rejects %s with MUSIC_INVALID_URL', (raw) => {
    expect(() => parseYouTubeUrl(raw)).toThrowError(DomainError);
    try {
      parseYouTubeUrl(raw);
    } catch (error) {
      expect((error as DomainError).code).toBe('MUSIC_INVALID_URL');
    }
  });

  it('validates trackId and builds canonical URL and thumbnail', () => {
    expect(isValidYouTubeVideoId(ID)).toBe(true);
    expect(isValidYouTubeVideoId('invalid')).toBe(false);
    expect(parseTrackId(ID)).toBe(ID);
    expect(canonicalYouTubeUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`);
    expect(() => parseTrackId('abc')).toThrowError(DomainError);
  });

  it('sanitizes control chars and clamps length', () => {
    expect(sanitizeMusicText('  Te\x00st\n  ', 10, 'fallback')).toBe('Test');
    expect(sanitizeMusicText('   ', 10, 'fallback')).toBe('fallback');
    expect(sanitizeMusicText('abcdefghijk', 5, 'fallback')).toBe('abcde');
    expect(sanitizeMusicText(null, 5, 'fallback')).toBe('fallback');
  });
});
