import { describe, expect, it } from 'vitest';
import { extractYouTubeVideoId, looksLikeYouTubeLinkInput, normalizeYouTubeInput, parseYouTubeLinkInput } from './music-url';

describe('music-url', () => {
  it('aceita formatos válidos do YouTube e normaliza URL canônica', () => {
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=abc')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeLinkInput('music.youtube.com/watch?v=dQw4w9WgXcQ').canonicalUrl).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
  });

  it('rejeita hosts e formatos inválidos', () => {
    expect(extractYouTubeVideoId('https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('https://youtube.com/watch?v=dQw4w9WgXcQX')).toBeNull();
    expect(parseYouTubeLinkInput('https://example.com/watch?v=dQw4w9WgXcQ').ok).toBe(false);
  });

  it('detecta intenção de link para mostrar erro inline', () => {
    expect(normalizeYouTubeInput('youtube.com/watch?v=dQw4w9WgXcQ')).toContain('https://');
    expect(looksLikeYouTubeLinkInput('youtube.com/xyz')).toBe(true);
    expect(looksLikeYouTubeLinkInput('lofi hip hop')).toBe(false);
  });
});
