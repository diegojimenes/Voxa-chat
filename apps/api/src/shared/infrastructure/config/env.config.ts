import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

export const ENV_CONFIG = Symbol('ENV_CONFIG');

const envSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(3101),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(16).default('voxa-local-dev-secret-change-in-production-32chars'),
  JWT_EXPIRES_IN: z.string().default('24h'),

  DB_DRIVER: z.enum(['sqlite', 'postgres']).default('sqlite'),
  SQLITE_PATH: z.string().default('./storage/voxa.db'),

  MEDIA_DRIVER: z.enum(['local', 's3']).default('local'),
  MEDIA_LOCAL_DIR: z.string().default('./storage/uploads'),
  MEDIA_PUBLIC_BASE_URL: z.string().default('/api/v1/media'),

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

  MUSIC_YTDLP_PATH: z.string().min(1).default('./bin/yt-dlp.exe'),
  MUSIC_YTDLP_JS_RUNTIME: z
    .string()
    .regex(/^node(?::[^\r\n]+)?$/)
    .default('node'),
  MUSIC_CACHE_DIR: z.string().min(1).default('./storage/music-cache'),
  MUSIC_STREAM_TOKEN_SECRET: z
    .string()
    .min(32)
    .default('voxa-local-dev-music-stream-secret-change-in-production-32chars'),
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
  SOUNDPAD_STREAM_TOKEN_SECRET: z
    .string()
    .min(32)
    .default('voxa-local-dev-soundpad-stream-secret-change-in-production-32c'),
  SOUNDPAD_ROOM_TOKEN_TTL_SEC: z.coerce.number().int().min(15).max(300).default(60),
  SOUNDPAD_OWNER_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
  SOUNDPAD_COOLDOWN_MS: z.coerce.number().int().min(500).max(10000).default(1800),
  SOUNDPAD_MAX_SOUNDS_PER_USER: z.coerce.number().int().min(1).max(100).default(32),

  FEED_LINK_PREVIEW_TIMEOUT_MS: z.coerce.number().int().min(1000).max(5000).default(4500),
  FEED_LINK_PREVIEW_MAX_BYTES: z.coerce.number().int().min(32768).max(524288).default(524288),
  FEED_LINK_PREVIEW_CACHE_TTL_MS: z.coerce.number().int().min(60000).max(3600000).default(900000),

  CONNECTION_DECLINE_COOLDOWN_MS: z.coerce.number().int().min(60000).max(604800000).default(86400000),
});

export type EnvConfig = z.infer<typeof envSchema>;

let loadedDotEnv = false;

export function loadEnvConfig(overrides: Partial<Record<keyof EnvConfig, string | number>> = {}): EnvConfig {
  if (!loadedDotEnv) {
    dotenv.config({ path: path.resolve(process.cwd(), '.env') });
    loadedDotEnv = true;
  }

  const raw: Record<string, unknown> = {
    ...process.env,
    ...overrides,
  };

  return envSchema.parse(raw);
}
