import { randomBytes } from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

export const ENV_CONFIG = Symbol('ENV_CONFIG');

export const MUSIC_PLAYBACK_MODES = ['client_sync', 'server_stream'] as const;
export type MusicPlaybackMode = (typeof MUSIC_PLAYBACK_MODES)[number];

const EPHEMERAL_DEV_SECRETS = {
  JWT_SECRET: randomBytes(32).toString('base64url'),
  MUSIC_STREAM_TOKEN_SECRET: randomBytes(32).toString('base64url'),
  SOUNDPAD_STREAM_TOKEN_SECRET: randomBytes(32).toString('base64url'),
  MEDIA_TOKEN_SECRET: randomBytes(32).toString('base64url'),
};

const FORBIDDEN_PLACEHOLDER_SECRETS = new Set([
  'trocar-por-segredo-forte-em-producao',
  'troque-por-um-segredo-aleatorio-de-32-caracteres-ou-mais',
  'troque-por-um-segredo-soundpad-de-32-caracteres-ou-mais',
  'troque-por-um-segredo-media-de-32-caracteres-ou-mais',
  'voxa-local-dev-secret-change-in-production-32chars',
  'voxa-local-dev-music-stream-secret-change-in-production-32chars',
  'voxa-local-dev-soundpad-stream-secret-change-in-production-32c',
  'changeme',
  'secret',
]);

function isPlaceholderSecret(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (trimmed.length < 32) return true;
  const lower = trimmed.toLowerCase();
  if (FORBIDDEN_PLACEHOLDER_SECRETS.has(lower)) return true;
  if (
    lower.includes('change-in-production') ||
    lower.includes('troque-por') ||
    lower.includes('trocar-por')
  ) {
    return true;
  }
  return false;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(0).max(65535).default(3101),
    CORS_ORIGIN: z
      .string()
      .default('http://localhost:5173,http://localhost:1420,http://tauri.localhost'),
    JWT_SECRET: z.string().min(32).optional(),
    JWT_EXPIRES_IN: z.string().default('24h'),
    INVITE_ADMIN_SECRET: z.string().min(32).optional(),

    DB_DRIVER: z.enum(['sqlite', 'postgres']).default('sqlite'),
    SQLITE_PATH: z.string().default('./storage/voxa.db'),

    MEDIA_DRIVER: z.enum(['local', 's3']).default('local'),
    MEDIA_LOCAL_DIR: z.string().default('./storage/uploads'),
    MEDIA_PUBLIC_BASE_URL: z.string().default('/api/v1/media'),
    MEDIA_TOKEN_SECRET: z.string().min(32).optional(),
    MEDIA_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(86400).default(3600),

    GIF_PROVIDER: z.enum(['auto', 'local', 'tenor', 'giphy']).default('auto'),
    TENOR_API_KEY: z.string().default(''),
    GIPHY_API_KEY: z.string().default(''),
    GIF_EXTERNAL_TIMEOUT_MS: z.coerce.number().int().min(500).max(15000).default(4000),

    VOICE_MAX_PARTICIPANTS: z.coerce.number().int().min(1).max(10).default(10),
    VOICE_HEARTBEAT_TTL_MS: z.coerce.number().int().min(5000).max(120000).default(30000),
    WEBRTC_STUN_URLS: z
      .string()
      .default('stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302'),
    WEBRTC_TURN_URLS: z.string().default(''),
    WEBRTC_TURN_USERNAME: z.string().default(''),
    WEBRTC_TURN_CREDENTIAL: z.string().default(''),

    MUSIC_PLAYBACK_MODE: z.enum(MUSIC_PLAYBACK_MODES).default('client_sync'),
    MUSIC_YTDLP_PATH: z.string().min(1).default('./bin/yt-dlp.exe'),
    MUSIC_YTDLP_JS_RUNTIME: z
      .string()
      .regex(/^node(?::[^\r\n]+)?$/)
      .default('node'),
    MUSIC_CACHE_DIR: z.string().min(1).default('./storage/music-cache'),
    MUSIC_STREAM_TOKEN_SECRET: z.string().min(32).optional(),
    MUSIC_STREAM_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(7200).default(1800),
    MUSIC_MAX_TRACK_DURATION_SEC: z.coerce.number().int().min(60).max(7200).default(1200),
    MUSIC_MAX_QUEUE_SIZE: z.coerce.number().int().min(1).max(100).default(30),
    MUSIC_SEARCH_RESULT_LIMIT: z.coerce.number().int().min(1).max(20).default(10),
    MUSIC_MAX_AUDIO_BYTES: z.coerce.number().int().min(1048576).max(268435456).default(67108864),
    MUSIC_DOWNLOAD_TIMEOUT_MS: z.coerce.number().int().min(10000).max(300000).default(90000),
    MUSIC_METADATA_TIMEOUT_MS: z.coerce.number().int().min(3000).max(60000).default(20000),
    MUSIC_PROVIDER_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(2),
    MUSIC_CACHE_MAX_BYTES: z.coerce.number().int().min(67108864).default(536870912),
    MUSIC_CACHE_TTL_MS: z.coerce.number().int().min(3600000).default(86400000),
    MUSIC_CACHE_SWEEP_INTERVAL_MS: z.coerce.number().int().min(60000).default(300000),

    SOUNDPAD_LOCAL_DIR: z.string().min(1).default('./storage/soundpad'),
    SOUNDPAD_STREAM_TOKEN_SECRET: z.string().min(32).optional(),
    SOUNDPAD_ROOM_TOKEN_TTL_SEC: z.coerce.number().int().min(15).max(300).default(60),
    SOUNDPAD_OWNER_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
    SOUNDPAD_COOLDOWN_MS: z.coerce.number().int().min(500).max(10000).default(1800),
    SOUNDPAD_MAX_SOUNDS_PER_USER: z.coerce.number().int().min(1).max(100).default(32),

    FEED_LINK_PREVIEW_TIMEOUT_MS: z.coerce.number().int().min(1000).max(5000).default(4500),
    FEED_LINK_PREVIEW_MAX_BYTES: z.coerce.number().int().min(32768).max(524288).default(524288),
    FEED_LINK_PREVIEW_CACHE_TTL_MS: z.coerce.number().int().min(60000).max(3600000).default(900000),

    CONNECTION_DECLINE_COOLDOWN_MS: z.coerce.number().int().min(60000).max(604800000).default(86400000),

    RATE_LIMIT_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      const secretKeys = [
        'JWT_SECRET',
        'MUSIC_STREAM_TOKEN_SECRET',
        'SOUNDPAD_STREAM_TOKEN_SECRET',
        'MEDIA_TOKEN_SECRET',
      ] as const;
      for (const key of secretKeys) {
        if (isPlaceholderSecret(data[key])) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} deve ser definido com um segredo forte (>= 32 caracteres, sem placeholder) em produção.`,
          });
        }
      }
      if (isPlaceholderSecret(data.INVITE_ADMIN_SECRET)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['INVITE_ADMIN_SECRET'],
          message: 'INVITE_ADMIN_SECRET deve ser definido com um segredo forte (>= 32 caracteres) em produção.',
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    JWT_SECRET: data.JWT_SECRET ?? EPHEMERAL_DEV_SECRETS.JWT_SECRET,
    MUSIC_STREAM_TOKEN_SECRET:
      data.MUSIC_STREAM_TOKEN_SECRET ?? EPHEMERAL_DEV_SECRETS.MUSIC_STREAM_TOKEN_SECRET,
    SOUNDPAD_STREAM_TOKEN_SECRET:
      data.SOUNDPAD_STREAM_TOKEN_SECRET ?? EPHEMERAL_DEV_SECRETS.SOUNDPAD_STREAM_TOKEN_SECRET,
    MEDIA_TOKEN_SECRET: data.MEDIA_TOKEN_SECRET ?? EPHEMERAL_DEV_SECRETS.MEDIA_TOKEN_SECRET,
    RATE_LIMIT_ENABLED:
      data.RATE_LIMIT_ENABLED !== undefined
        ? data.RATE_LIMIT_ENABLED
        : data.NODE_ENV !== 'test',
  }));

export type EnvConfig = z.infer<typeof envSchema>;

let loadedDotEnv = false;

export function loadEnvConfig(
  overrides: Partial<Record<keyof EnvConfig, string | number>> = {},
): EnvConfig {
  if (!loadedDotEnv) {
    dotenv.config({ path: path.resolve(process.cwd(), '.env') });
    loadedDotEnv = true;
  }

  const raw: Record<string, unknown> = {
    ...process.env,
    ...overrides,
  };

  // Normalize empty-string secrets to undefined so production fails fast and dev uses ephemeral random secrets
  for (const key of [
    'JWT_SECRET',
    'MUSIC_STREAM_TOKEN_SECRET',
    'SOUNDPAD_STREAM_TOKEN_SECRET',
    'MEDIA_TOKEN_SECRET',
    'INVITE_ADMIN_SECRET',
  ]) {
    if (typeof raw[key] === 'string' && raw[key].trim() === '') {
      delete raw[key];
    }
  }

  return envSchema.parse(raw);
}
