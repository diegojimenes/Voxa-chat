import { describe, expect, it } from 'vitest';
import { FEED_COMMENT_MAX_LENGTH } from '@voxa/contracts';
import { FeedComment } from './feed-comment.entity';

const POST_ID = '11111111-1111-4111-8111-111111111111';
const AUTHOR_ID = '22222222-2222-4222-8222-222222222222';
const POST_OWNER_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ID = '44444444-4444-4444-8444-444444444444';

describe('FeedComment Entity', () => {
  it('accepts emoji-only, sticker-only, and text+sticker comments within 300 chars', () => {
    const emojiOnly = FeedComment.create({
      id: '55555555-5555-4555-8555-555555555551',
      postId: POST_ID,
      authorId: AUTHOR_ID,
      content: '  🔥  ',
      nowIso: '2026-12-24T10:00:00.000Z',
    });
    expect(emojiOnly.content).toBe('🔥');
    expect(emojiOnly.sticker).toBeNull();

    const stickerOnly = FeedComment.create({
      id: '55555555-5555-4555-8555-555555555552',
      postId: POST_ID,
      authorId: AUTHOR_ID,
      content: '',
      sticker: {
        stickerId: '66666666-6666-4666-8666-666666666666',
        url: '/api/v1/stickers/assets/gg.png',
        mediaKey: null,
        label: 'GG',
      },
      nowIso: '2026-12-24T10:00:00.000Z',
    });
    expect(stickerOnly.content).toBe('');
    expect(stickerOnly.sticker?.label).toBe('GG');
    expect(stickerOnly.canBeDeletedBy(AUTHOR_ID, POST_OWNER_ID)).toBe(true);
    expect(stickerOnly.canBeDeletedBy(POST_OWNER_ID, POST_OWNER_ID)).toBe(true);
    expect(stickerOnly.canBeDeletedBy(OTHER_ID, POST_OWNER_ID)).toBe(false);
  });

  it('rejects empty comments and comments longer than 300 chars', () => {
    expect(() =>
      FeedComment.create({
        id: '55555555-5555-4555-8555-555555555553',
        postId: POST_ID,
        authorId: AUTHOR_ID,
        content: '   ',
        sticker: null,
        nowIso: '2026-12-24T10:00:00.000Z',
      }),
    ).toThrow(/texto, emoji ou figurinha/i);

    expect(() =>
      FeedComment.create({
        id: '55555555-5555-4555-8555-555555555554',
        postId: POST_ID,
        authorId: AUTHOR_ID,
        content: 'x'.repeat(FEED_COMMENT_MAX_LENGTH + 1),
        nowIso: '2026-12-24T10:00:00.000Z',
      }),
    ).toThrow(/300/);
  });
});
