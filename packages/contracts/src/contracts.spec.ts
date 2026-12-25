import { describe, expect, it } from 'vitest';
import {
  CONNECTION_WS_EVENTS,
  createFeedCommentRequestSchema,
  createPostRequestSchema,
  createStickerRequestSchema,
  editMessageRequestSchema,
  deletePostParamsSchema,
  ERROR_CODES,
  FEED_COMMENT_MAX_LENGTH,
  FEED_POST_MAX_LENGTH,
  feedListQuerySchema,
  followUserResponseSchema,
  formatChatMessagePreview,
  gifSearchQuerySchema,
  linkPreviewRequestSchema,
  MAX_GIF_SIZE_BYTES,
  MAX_IMAGE_SIZE_BYTES,
  MAX_STICKER_SIZE_BYTES,
  mediaPurposeSchema,
  MESSAGING_WS_EVENTS,
  publicUserProfileResponseSchema,
  registerRequestSchema,
  requestConnectionBodySchema,
  sendChannelMessageRequestSchema,
  sendDirectMessageRequestSchema,
  SOUNDPAD_ALLOWED_MIME_TYPES,
  SOUNDPAD_COOLDOWN_DEFAULT_MS,
  SOUNDPAD_MAX_DURATION_MS,
  SOUNDPAD_MAX_SIZE_BYTES,
  SOUNDPAD_WS_EVENTS,
  createSoundpadSoundMetadataSchema,
  soundpadListQuerySchema,
  soundpadPlayedEventSchema,
  soundpadPlayPayloadSchema,
  updateProfileRequestSchema,
  USER_BIO_MAX_LENGTH,
  VOICE_WS_EVENTS,
  voiceJoinPayloadSchema,
  voiceSignalOfferPayloadSchema,
  wsChannelMessageNotifyEventSchema,
  wsChannelMessageUpdatedEventSchema,
  wsConnectionUpdatedEventSchema,
  wsSendChannelMessagePayloadSchema,
  wsEditChannelMessagePayloadSchema,
  wsEditDirectMessagePayloadSchema,
  wsDirectMessageUpdatedEventSchema,
} from './index.js';

describe('@voxa/contracts', () => {
  it('validates message edit payloads and exposes update events', () => {
    const messageId = '11111111-1111-4111-8111-111111111111';
    const channelId = '22222222-2222-4222-8222-222222222222';
    const conversationId = '33333333-3333-4333-8333-333333333333';
    expect(editMessageRequestSchema.safeParse({ content: ' corrigida ' }).success).toBe(true);
    expect(editMessageRequestSchema.parse({ content: '   ' }).content).toBe('');
    expect(wsEditChannelMessagePayloadSchema.safeParse({ channelId, messageId, content: 'ok' }).success).toBe(true);
    expect(wsEditDirectMessagePayloadSchema.safeParse({ conversationId, messageId, content: 'ok' }).success).toBe(true);
    expect(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_EDIT).toBe('channel:message:edit');
    expect(MESSAGING_WS_EVENTS.DM_MESSAGE_UPDATED).toBe('dm:message:updated');
    expect(wsChannelMessageUpdatedEventSchema.safeParse({}).success).toBe(false);
    expect(wsDirectMessageUpdatedEventSchema.safeParse({}).success).toBe(false);
  });
  it('enforces 1000-char max limit and non-empty rule on feed posts', () => {
    expect(FEED_POST_MAX_LENGTH).toBe(1000);
    expect(createPostRequestSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(createPostRequestSchema.safeParse({}).success).toBe(false);
    expect(
      createPostRequestSchema.safeParse({ content: 'a'.repeat(1000) }).success,
    ).toBe(true);
    expect(
      createPostRequestSchema.safeParse({ content: 'a'.repeat(1001) }).success,
    ).toBe(false);
    expect(
      createPostRequestSchema.safeParse({ mediaKey: 'feed/2026/12/img.webp' }).success,
    ).toBe(true);
  });

  it('validates DELETE /api/v1/feed/posts/:postId params', () => {
    expect(
      deletePostParamsSchema.safeParse({
        postId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(true);
    expect(deletePostParamsSchema.safeParse({ postId: 'not-a-uuid' }).success).toBe(false);
  });

  it('normalizes username and email in register schema', () => {
    const parsed = registerRequestSchema.parse({
      inviteCode: 'invite-code-with-adequate-length',
      username: '  Diego_Dev ',
      displayName: '  Diego  ',
      email: '  DIEGO@Exemplo.COM ',
      password: 'Password123',
    });
    expect(parsed.username).toBe('diego_dev');
    expect(parsed.displayName).toBe('Diego');
    expect(parsed.email).toBe('diego@exemplo.com');
  });

  it('validates voice join and signal offer payloads', () => {
    expect(VOICE_WS_EVENTS.JOIN).toBe('voice:join');
    expect(VOICE_WS_EVENTS.SCREEN_START).toBe('voice:screen:start');
    expect(
      voiceJoinPayloadSchema.safeParse({
        channelId: '22222222-2222-4222-8222-222222222222',
        muted: false,
      }).success,
    ).toBe(true);
    expect(
      voiceSignalOfferPayloadSchema.safeParse({
        channelId: '22222222-2222-4222-8222-222222222222',
        targetUserId: '33333333-3333-4333-8333-333333333333',
        sdp: { type: 'offer', sdp: 'v=0...' },
        reason: 'initial',
      }).success,
    ).toBe(true);
  });

  it('validates channel:message:notify event schema and constant', () => {
    expect(MESSAGING_WS_EVENTS.CHANNEL_MESSAGE_NOTIFICATION).toBe(
      'channel:message:notify',
    );
    const parsed = wsChannelMessageNotifyEventSchema.safeParse({
      groupId: '11111111-1111-4111-8111-111111111111',
      channelId: '22222222-2222-4222-8222-222222222222',
      channelName: 'geral',
      previewText: 'Mensagem nova!',
      message: {
        id: '33333333-3333-4333-8333-333333333333',
        channelId: '22222222-2222-4222-8222-222222222222',
        author: {
          id: '44444444-4444-4444-8444-444444444444',
          username: 'marina',
          displayName: 'Marina',
          avatarUrl: null,
          online: true,
        },
        content: 'Mensagem nova!',
        attachment: null,
        createdAt: '2026-12-23T12:00:00.000Z',
      },
    });
    expect(parsed.success).toBe(true);
  });

  it('enforces chat media, sticker, gif and attachment validation rules', () => {
    expect(ERROR_CODES).toContain('EMPTY_MESSAGE');
    expect(ERROR_CODES).toContain('INVALID_MEDIA_URL');
    expect(ERROR_CODES).toContain('STICKER_NOT_FOUND');
    expect(MAX_IMAGE_SIZE_BYTES).toBe(5 * 1024 * 1024);
    expect(MAX_GIF_SIZE_BYTES).toBe(8 * 1024 * 1024);
    expect(MAX_STICKER_SIZE_BYTES).toBe(1 * 1024 * 1024);
    expect(mediaPurposeSchema.parse('chat')).toBe('chat');

    // Empty message rejected
    expect(sendChannelMessageRequestSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(sendDirectMessageRequestSchema.safeParse({}).success).toBe(false);

    // Image without caption allowed
    expect(
      sendChannelMessageRequestSchema.safeParse({
        attachment: { type: 'IMAGE', mediaKey: 'chat/2026/12/a.png' },
      }).success,
    ).toBe(true);

    // GIF requires mediaKey or url
    expect(
      sendChannelMessageRequestSchema.safeParse({
        attachment: { type: 'GIF' },
      }).success,
    ).toBe(false);
    expect(
      sendChannelMessageRequestSchema.safeParse({
        content: 'boa!',
        attachment: { type: 'GIF', url: '/api/v1/gifs/assets/gg-vitoria.gif' },
      }).success,
    ).toBe(true);

    // Sticker allowed without text, rejected with text
    expect(
      wsSendChannelMessagePayloadSchema.safeParse({
        channelId: '22222222-2222-4222-8222-222222222222',
        attachment: {
          type: 'STICKER',
          stickerId: '55555555-5555-4555-8555-555555555555',
        },
      }).success,
    ).toBe(true);
    expect(
      sendDirectMessageRequestSchema.safeParse({
        content: 'legenda proibida',
        attachment: {
          type: 'STICKER',
          stickerId: '55555555-5555-4555-8555-555555555555',
        },
      }).success,
    ).toBe(false);

    expect(
      createStickerRequestSchema.safeParse({
        mediaKey: 'stickers/2026/12/x.png',
        label: 'GG',
      }).success,
    ).toBe(true);
    expect(gifSearchQuerySchema.parse({}).limit).toBe(20);
  });

  it('formats chat message previews consistently for notifications and DMs', () => {
    expect(formatChatMessagePreview('', { type: 'IMAGE' })).toBe('Imagem');
    expect(formatChatMessagePreview('olha esse bug', { type: 'IMAGE' })).toBe(
      'Imagem: olha esse bug',
    );
    expect(formatChatMessagePreview('', { type: 'GIF' })).toBe('GIF');
    expect(formatChatMessagePreview('boa demais', { type: 'GIF' })).toBe('GIF: boa demais');
    expect(formatChatMessagePreview('', { type: 'STICKER', label: 'GG!' })).toBe('Figurinha');
    expect(formatChatMessagePreview('Oi pessoal', null)).toBe('Oi pessoal');
  });

  it('validates soundpad constants, error codes, REST metadata and WS schemas', () => {
    expect(SOUNDPAD_MAX_SIZE_BYTES).toBe(2 * 1024 * 1024);
    expect(SOUNDPAD_MAX_DURATION_MS).toBe(10_000);
    expect(SOUNDPAD_COOLDOWN_DEFAULT_MS).toBe(1800);
    expect(SOUNDPAD_ALLOWED_MIME_TYPES).toEqual([
      'audio/mpeg',
      'audio/ogg',
      'audio/wav',
      'audio/webm',
    ]);
    expect(SOUNDPAD_WS_EVENTS.PLAY).toBe('soundpad:play');
    expect(SOUNDPAD_WS_EVENTS.PLAYED).toBe('soundpad:played');
    expect(ERROR_CODES).toContain('SOUNDPAD_SOUND_NOT_FOUND');
    expect(ERROR_CODES).toContain('SOUNDPAD_AUDIO_TOO_LARGE');
    expect(ERROR_CODES).toContain('SOUNDPAD_AUDIO_TOO_LONG');
    expect(ERROR_CODES).toContain('SOUNDPAD_COOLDOWN_ACTIVE');
    expect(ERROR_CODES).toContain('SOUNDPAD_STREAM_TOKEN_INVALID');

    expect(soundpadListQuerySchema.parse({}).scope).toBe('all');
    expect(
      createSoundpadSoundMetadataSchema.parse({ label: '  Airhorn  ', emoji: '   ' }),
    ).toEqual({ label: 'Airhorn', emoji: undefined });
    expect(
      createSoundpadSoundMetadataSchema.safeParse({ label: '   ' }).success,
    ).toBe(false);
    expect(
      soundpadPlayPayloadSchema.safeParse({
        channelId: '11111111-1111-4111-8111-111111111111',
        soundId: '22222222-2222-4222-8222-222222222222',
      }).success,
    ).toBe(true);
    expect(
      soundpadPlayedEventSchema.safeParse({
        playbackId: '33333333-3333-4333-8333-333333333333',
        channelId: '11111111-1111-4111-8111-111111111111',
        sound: {
          id: '22222222-2222-4222-8222-222222222222',
          label: 'Airhorn',
          emoji: '📣',
          mimeType: 'audio/wav',
          sizeBytes: 12000,
          durationMs: 950,
          audioUrl: '/api/v1/soundpad/assets/voxa-airhorn.wav',
          ownerId: null,
          isOfficial: true,
          createdAt: '2026-12-24T00:00:00.000Z',
        },
        triggeredBy: {
          id: '44444444-4444-4444-8444-444444444444',
          displayName: 'Diego',
        },
        triggeredAtMs: 1700000000000,
      }).success,
    ).toBe(true);
  });

  it('validates feed social scopes, follow response, comments (<=300/sticker) and link preview schemas', () => {
    expect(FEED_COMMENT_MAX_LENGTH).toBe(300);
    expect(ERROR_CODES).toContain('USER_NOT_FOUND');
    expect(ERROR_CODES).toContain('SELF_FOLLOW_NOT_ALLOWED');
    expect(ERROR_CODES).toContain('COMMENT_NOT_FOUND');
    expect(ERROR_CODES).toContain('EMPTY_COMMENT');
    expect(ERROR_CODES).toContain('INVALID_EMBED_URL');
    expect(ERROR_CODES).toContain('LINK_PREVIEW_UNAVAILABLE');

    expect(feedListQuerySchema.parse({}).scope).toBe('following');
    expect(feedListQuerySchema.parse({ scope: 'explore' }).scope).toBe('explore');
    expect(createPostRequestSchema.safeParse({ linkUrl: 'https://youtu.be/dQw4w9WgXcQ' }).success).toBe(true);

    expect(createFeedCommentRequestSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(createFeedCommentRequestSchema.safeParse({ content: '🔥' }).success).toBe(true);
    expect(createFeedCommentRequestSchema.safeParse({ content: 'a'.repeat(301) }).success).toBe(false);
    expect(
      createFeedCommentRequestSchema.safeParse({
        stickerId: '55555555-5555-4555-8555-555555555555',
      }).success,
    ).toBe(true);

    expect(linkPreviewRequestSchema.safeParse({ url: 'https://example.com' }).success).toBe(true);
    expect(
      followUserResponseSchema.safeParse({
        userId: '11111111-1111-4111-8111-111111111111',
        following: true,
        followersCount: 1,
        followingCount: 2,
      }).success,
    ).toBe(true);
  });

  it('validates user bio, bilateral connections and DM request contracts', () => {
    expect(ERROR_CODES).toContain('RATE_LIMIT_EXCEEDED');
    expect(USER_BIO_MAX_LENGTH).toBe(220);
    expect(CONNECTION_WS_EVENTS.UPDATED).toBe('connection:updated');
    expect(ERROR_CODES).toContain('SELF_CONNECTION_NOT_ALLOWED');
    expect(ERROR_CODES).toContain('CONNECTION_NOT_FOUND');
    expect(ERROR_CODES).toContain('CONNECTION_REQUEST_COOLDOWN');
    expect(ERROR_CODES).toContain('DM_REQUEST_PENDING_ACCEPTANCE');
    expect(ERROR_CODES).toContain('DM_REQUEST_DECLINED');

    expect(updateProfileRequestSchema.parse({ bio: '  Dev Fullstack  ' }).bio).toBe('Dev Fullstack');
    expect(updateProfileRequestSchema.parse({ bio: '   ' }).bio).toBeNull();
    expect(updateProfileRequestSchema.safeParse({ bio: 'a'.repeat(221) }).success).toBe(false);

    expect(
      requestConnectionBodySchema.safeParse({
        targetUserId: '11111111-1111-4111-8111-111111111111',
      }).success,
    ).toBe(true);

    expect(
      wsConnectionUpdatedEventSchema.safeParse({
        connectionId: '11111111-1111-4111-8111-111111111111',
        peerUserId: '22222222-2222-4222-8222-222222222222',
        viewerStatus: 'PENDING_RECEIVED',
        recordStatus: 'PENDING',
        source: 'DM_REQUEST',
        requesterId: '22222222-2222-4222-8222-222222222222',
        updatedAt: '2026-12-24T12:00:00.000Z',
      }).success,
    ).toBe(true);

    expect(
      publicUserProfileResponseSchema.safeParse({
        user: {
          id: '11111111-1111-4111-8111-111111111111',
          username: 'diego',
          displayName: 'Diego',
          avatarUrl: null,
          online: true,
          bio: 'Construindo o Voxa',
          createdAt: '2026-12-24T12:00:00.000Z',
          followersCount: 3,
          followingCount: 2,
          connectionsCount: 1,
        },
        relationship: {
          isSelf: false,
          isFollowing: true,
          isFollowedBy: false,
          connectionStatus: 'CONNECTED',
          connectionId: '33333333-3333-4333-8333-333333333333',
          connectionSource: 'CONNECTION',
          dmConversationId: null,
        },
      }).success,
    ).toBe(true);
  });
});
