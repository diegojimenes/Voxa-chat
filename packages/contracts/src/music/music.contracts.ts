import { z } from 'zod';

export const MUSIC_QUEUE_MAX_SIZE = 30;
export const MUSIC_TRACK_MAX_DURATION_SEC = 1200; // 20 min
export const MUSIC_SEARCH_RESULT_LIMIT = 10;
export const MUSIC_STREAM_TOKEN_TTL_SEC = 1800; // 30 min > duração máxima de 20 min
export const MUSIC_THUMBNAIL_BASE_URL = 'https://i.ytimg.com/vi';

export const MUSIC_WS_EVENTS = {
  STATE_GET: 'music:state:get',
  QUEUE_ADD: 'music:queue:add',
  PLAYBACK_PAUSE: 'music:playback:pause',
  PLAYBACK_RESUME: 'music:playback:resume',
  PLAYBACK_SKIP: 'music:playback:skip',
  PLAYBACK_SEEK: 'music:playback:seek',
  QUEUE_REMOVE: 'music:queue:remove',
  PLAYBACK_STOP: 'music:playback:stop',
  STATE_UPDATED: 'music:state:updated',
} as const;

export const youTubeVideoIdSchema = z.string().regex(/^[A-Za-z0-9_-]{11}$/);
export const musicSourceSchema = z.literal('youtube');

export const musicTrackRequestedBySchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
});

export const musicTrackDtoSchema = z.object({
  id: youTubeVideoIdSchema,
  source: musicSourceSchema,
  title: z.string().min(1),
  channelName: z.string(),
  durationSec: z.number().int().positive(),
  thumbnailUrl: z.string().url(),
  requestedBy: musicTrackRequestedBySchema,
  addedAtMs: z.number().int().nonnegative(),
});
export type MusicTrackDto = z.infer<typeof musicTrackDtoSchema>;

export const musicPlaybackStatusSchema = z.enum(['idle', 'loading', 'playing', 'paused']);
export type MusicPlaybackStatus = z.infer<typeof musicPlaybackStatusSchema>;

export const musicLastErrorSchema = z.object({
  code: z.enum([
    'MUSIC_PROVIDER_UNAVAILABLE',
    'MUSIC_TRACK_NOT_AVAILABLE',
    'MUSIC_LIVESTREAM_UNSUPPORTED',
    'MUSIC_TRACK_TOO_LONG',
    'MUSIC_AUDIO_TOO_LARGE',
  ]),
  message: z.string(),
  occurredAtMs: z.number().int().nonnegative(),
});
export type MusicLastError = z.infer<typeof musicLastErrorSchema>;

export const musicRoomStateDtoSchema = z.object({
  channelId: z.string().uuid(),
  revision: z.number().int().nonnegative(),
  status: musicPlaybackStatusSchema,
  currentTrack: musicTrackDtoSchema.nullable(),
  queue: z.array(musicTrackDtoSchema).max(100),
  maxQueueSize: z.number().int().positive(),
  startedAtServerMs: z.number().int().nonnegative().nullable(),
  pausedPositionMs: z.number().int().nonnegative().nullable(),
  serverNowMs: z.number().int().nonnegative(),
  positionMs: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  streamUrl: z.string().nullable(),
  streamTokenExpiresAtMs: z.number().int().nonnegative().nullable(),
  audioMimeType: z.enum(['audio/mp4', 'audio/webm']).nullable(),
  lastError: musicLastErrorSchema.nullable(),
});
export type MusicRoomStateDto = z.infer<typeof musicRoomStateDtoSchema>;

export const musicSearchResultDtoSchema = z.object({
  id: youTubeVideoIdSchema,
  source: musicSourceSchema,
  title: z.string().min(1),
  channelName: z.string(),
  durationSec: z.number().int().nonnegative(),
  thumbnailUrl: z.string().url(),
});
export type MusicSearchResultDto = z.infer<typeof musicSearchResultDtoSchema>;

export const musicSearchResponseSchema = z.object({
  query: z.string(),
  results: z.array(musicSearchResultDtoSchema),
});
export type MusicSearchResponse = z.infer<typeof musicSearchResponseSchema>;

export const musicSearchQuerySchema = z.object({
  channelId: z.string().uuid(),
  q: z.string().trim().min(2).max(120),
});
export type MusicSearchQuery = z.infer<typeof musicSearchQuerySchema>;

export const musicChannelPayloadSchema = z.object({ channelId: z.string().uuid() });
export const musicStateGetPayloadSchema = musicChannelPayloadSchema;

export const musicQueueAddPayloadSchema = z.object({
  channelId: z.string().uuid(),
  trackId: youTubeVideoIdSchema.optional(),
  url: z.string().trim().min(1).max(512).optional(),
}).refine((v) => Boolean(v.trackId) !== Boolean(v.url), {
  message: 'Informe exatamente um entre trackId ou url.',
});
export type MusicQueueAddPayload = z.infer<typeof musicQueueAddPayloadSchema>;

export const musicQueueRemovePayloadSchema = z.object({
  channelId: z.string().uuid(),
  trackId: youTubeVideoIdSchema,
});

export const musicSeekPayloadSchema = z.object({
  channelId: z.string().uuid(),
  positionMs: z.number().int().nonnegative(),
});

export const musicActionAckDataSchema = z.object({ state: musicRoomStateDtoSchema });
export const musicQueueAddAckDataSchema = z.object({
  state: musicRoomStateDtoSchema,
  addedTrack: musicTrackDtoSchema,
});
export const musicQueueRemoveAckDataSchema = z.object({
  state: musicRoomStateDtoSchema,
  removedTrackId: youTubeVideoIdSchema,
});
export type MusicActionAckData = z.infer<typeof musicActionAckDataSchema>;
export type MusicQueueAddAckData = z.infer<typeof musicQueueAddAckDataSchema>;
export type MusicQueueRemoveAckData = z.infer<typeof musicQueueRemoveAckDataSchema>;
