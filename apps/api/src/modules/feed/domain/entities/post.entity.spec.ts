import { describe, expect, it } from 'vitest';
import { FEED_POST_MAX_LENGTH, Post } from './post.entity';

describe('Post Entity', () => {
  it('rejects empty posts (whitespace only, no mediaKey and no embed)', () => {
    expect(() =>
      Post.create({
        id: '11111111-1111-4111-8111-111111111111',
        authorId: '22222222-2222-4222-8222-222222222222',
        content: '   ',
        mediaKey: null,
        embed: null,
        nowIso: '2026-12-23T12:00:00.000Z',
      }),
    ).toThrowError(/texto, imagem ou link/i);
  });

  it('rejects posts exceeding 1000 characters and allows text-only, media-only, or embed-only', () => {
    expect(() =>
      Post.create({
        id: '11111111-1111-4111-8111-111111111111',
        authorId: '22222222-2222-4222-8222-222222222222',
        content: 'a'.repeat(FEED_POST_MAX_LENGTH + 1),
        nowIso: '2026-12-23T12:00:00.000Z',
      }),
    ).toThrowError(/1000/);

    const textOnly = Post.create({
      id: '11111111-1111-4111-8111-111111111111',
      authorId: '22222222-2222-4222-8222-222222222222',
      content: '  Ola comunidade!  ',
      nowIso: '2026-12-23T12:00:00.000Z',
    });
    expect(textOnly.content).toBe('Ola comunidade!');
    expect(textOnly.mediaKey).toBeNull();
    expect(textOnly.commentsCount).toBe(0);

    const imageOnly = Post.create({
      id: '11111111-1111-4111-8111-111111111112',
      authorId: '22222222-2222-4222-8222-222222222222',
      mediaKey: 'feed/2026/12/img.png',
      nowIso: '2026-12-23T12:00:00.000Z',
    });
    expect(imageOnly.content).toBeNull();
    expect(imageOnly.mediaKey).toBe('feed/2026/12/img.png');

    const linkOnly = Post.create({
      id: '11111111-1111-4111-8111-111111111113',
      authorId: '22222222-2222-4222-8222-222222222222',
      embed: {
        provider: 'youtube',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        title: 'Video',
        description: null,
        imageUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        siteName: 'YouTube',
        videoId: 'dQw4w9WgXcQ',
        embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      },
      nowIso: '2026-12-24T10:00:00.000Z',
    });
    expect(linkOnly.content).toBeNull();
    expect(linkOnly.embed?.provider).toBe('youtube');
  });
});
