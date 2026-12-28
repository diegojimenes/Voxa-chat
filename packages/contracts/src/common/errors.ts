import { z } from 'zod';

export const ERROR_CODES = [
  // Auth / Permission
  'UNAUTHORIZED',
  'INVALID_CREDENTIALS',
  'FORBIDDEN',
  // Validation / Generic
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMIT_EXCEEDED',
  'INVITE_LIMIT_REACHED',
  'INTERNAL_SERVER_ERROR',
  // Users
  'USERNAME_TAKEN',
  'EMAIL_TAKEN',
  // Groups / Channels
  'GROUP_NOT_FOUND',
  'INVALID_INVITE_CODE',
  'OWNER_CANNOT_LEAVE',
  'CHANNEL_NOT_FOUND',
  'INVALID_CHANNEL_TYPE',
  'CHANNEL_NAME_TAKEN',
  'MEMBER_NOT_FOUND',
  'CANNOT_MANAGE_OWNER',
  'MEDIA_NOT_OWNED',
  // Messaging
  'DM_SELF_NOT_ALLOWED',
  'CONVERSATION_NOT_FOUND',
  'MESSAGE_NOT_FOUND',
  'EMPTY_MESSAGE',
  // Voice / Screen Share
  'VOICE_ROOM_FULL',
  'VOICE_NOT_IN_ROOM',
  'VOICE_PEER_NOT_IN_ROOM',
  'SCREEN_SHARE_ALREADY_ACTIVE',
  'SCREEN_SHARE_NOT_OWNER',
  // Media / Stickers / GIFs / Feed
  'MEDIA_TOO_LARGE',
  'MEDIA_UNSUPPORTED_TYPE',
  'MEDIA_NOT_FOUND',
  'INVALID_MEDIA_URL',
  'STICKER_NOT_FOUND',
  'EMPTY_POST',
  'POST_NOT_FOUND',
  // Music bot
  'MUSIC_INVALID_URL',
  'MUSIC_INVALID_SEEK',
  'MUSIC_LIVESTREAM_UNSUPPORTED',
  'MUSIC_TRACK_TOO_LONG',
  'MUSIC_AUDIO_TOO_LARGE',
  'MUSIC_TRACK_NOT_AVAILABLE',
  'MUSIC_ALREADY_IN_QUEUE',
  'MUSIC_QUEUE_FULL',
  'MUSIC_NOT_PLAYING',
  'MUSIC_AUDIO_NOT_READY',
  'MUSIC_TRACK_NOT_FOUND',
  'MUSIC_TRACK_NOT_IN_QUEUE',
  'MUSIC_STREAM_TOKEN_INVALID',
  'MUSIC_RANGE_NOT_SATISFIABLE',
  'MUSIC_PROVIDER_UNAVAILABLE',
  // Soundpad
  'SOUNDPAD_SOUND_NOT_FOUND',
  'SOUNDPAD_AUDIO_TOO_LARGE',
  'SOUNDPAD_AUDIO_TOO_LONG',
  'SOUNDPAD_UNSUPPORTED_TYPE',
  'SOUNDPAD_INVALID_AUDIO',
  'SOUNDPAD_COOLDOWN_ACTIVE',
  'SOUNDPAD_LIMIT_REACHED',
  'SOUNDPAD_STREAM_TOKEN_INVALID',
  'SOUNDPAD_RANGE_NOT_SATISFIABLE',
  // Users / Social Graph / Feed Extensions
  'USER_NOT_FOUND',
  'SELF_FOLLOW_NOT_ALLOWED',
  'COMMENT_NOT_FOUND',
  'EMPTY_COMMENT',
  'INVALID_EMBED_URL',
  'LINK_PREVIEW_UNAVAILABLE',
  // Connections & DM Requests
  'SELF_CONNECTION_NOT_ALLOWED',
  'CONNECTION_NOT_FOUND',
  'CONNECTION_REQUEST_COOLDOWN',
  'DM_REQUEST_PENDING_ACCEPTANCE',
  'DM_REQUEST_DECLINED',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorPayloadSchema = z.object({
  code: errorCodeSchema,
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});

export type ErrorPayload = z.infer<typeof errorPayloadSchema>;

export const httpErrorResponseSchema = z.object({
  error: errorPayloadSchema,
});

export type HttpErrorResponse = z.infer<typeof httpErrorResponseSchema>;

export type WsAck<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorPayload };
