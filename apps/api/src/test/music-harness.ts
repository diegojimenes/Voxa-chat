import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { RealtimeEmitterPort } from '../shared/domain/ports/realtime-emitter.port';
import type { UserProfileReaderPort } from '../modules/auth/domain/ports/user-profile-reader.port';
import { KeyedMusicLock } from '../modules/music/application/services/keyed-music-lock';
import { MusicRoomOrchestrator } from '../modules/music/application/services/music-room.orchestrator';
import { MusicStateMapper } from '../modules/music/application/services/music-state.mapper';
import type { MusicAudioCachePort, PreparedAudioFile } from '../modules/music/domain/ports/music-audio-cache.port';
import type { MusicPlaybackRuntimePort } from '../modules/music/domain/ports/music-playback-runtime.port';
import type {
  MusicCandidate,
  MusicDownloadInput,
  MusicDownloadOutput,
  MusicProviderPort,
  MusicTrackInspection,
} from '../modules/music/domain/ports/music-provider.port';
import type { MusicRoomPresencePort } from '../modules/music/domain/ports/music-room-presence.port';
import type { StreamTokenServicePort } from '../modules/music/domain/ports/stream-token.port';
import type { VoiceMusicStatePort } from '../modules/music/domain/ports/voice-music-state.port';
import { InMemoryVoiceMusicStore } from '../modules/music/infrastructure/state/in-memory-voice-music.store';
import { MusicRoomRuntimeRegistry } from '../modules/music/infrastructure/runtime/music-room-runtime.registry';
import { HmacStreamTokenService } from '../modules/music/infrastructure/security/hmac-stream-token.service';
import type { MusicPlaybackMode } from '../modules/music/domain/entities/music-room';
import type { EnvConfig } from '../shared/infrastructure/config/env.config';
import type { ClockPort } from '../shared/domain/ports/clock.port';

export const CHANNEL_ID = '11111111-1111-4111-8111-111111111111';
export const USER_ID = '22222222-2222-4222-8222-222222222222';
export const TRACK_A = 'dQw4w9WgXcQ';
export const TRACK_B = 'aaaaaaaaaaa';
export const TRACK_C = 'bbbbbbbbbbb';

export function fakeClock(initialMs = 1_000_000): ClockPort & { setMs(ms: number): void } {
  let now = initialMs;
  return {
    now: () => new Date(now),
    nowIso: () => new Date(now).toISOString(),
    nowMs: () => now,
    setMs: (ms: number) => {
      now = ms;
    },
  };
}

export function fakeEnv(overrides: Partial<EnvConfig> = {}): EnvConfig {
  return {
    CORS_ORIGIN: 'http://localhost:5173',
    MUSIC_PLAYBACK_MODE: 'client_sync',
    MUSIC_STREAM_TOKEN_SECRET: 'voxa-local-dev-music-stream-secret-change-in-production-32chars',
    MUSIC_STREAM_TOKEN_TTL_SEC: 1800,
    MUSIC_MAX_TRACK_DURATION_SEC: 1200,
    MUSIC_MAX_QUEUE_SIZE: 30,
    MUSIC_MAX_AUDIO_BYTES: 1024 * 1024,
    MUSIC_METADATA_TIMEOUT_MS: 5000,
    MUSIC_DOWNLOAD_TIMEOUT_MS: 9000,
    MUSIC_PROVIDER_CONCURRENCY: 2,
    MUSIC_CACHE_DIR: './storage/music-cache',
    MUSIC_YTDLP_PATH: './bin/yt-dlp.exe',
    MUSIC_YTDLP_JS_RUNTIME: 'node',
    MUSIC_SEARCH_RESULT_LIMIT: 10,
    VOICE_MAX_PARTICIPANTS: 10,
    VOICE_HEARTBEAT_TTL_MS: 30000,
    ...overrides,
  } as EnvConfig;
}

export class FakeRealtime implements RealtimeEmitterPort {
  readonly broadcasts: Array<{ channelId: string; event: string; payload: unknown }> = [];
  emitToUser(): void {}
  emitToSocket(): void {}
  emitToGroup(): void {}
  emitToChannel(): void {}
  emitToVoiceRoom(channelId: string, event: string, payload: unknown): void {
    this.broadcasts.push({ channelId, event, payload });
  }
  emitToAllAuthenticated(): void {}
  joinSocketToRoom(): void {}
  leaveSocketFromRoom(): void {}
  joinUserSocketsToRoom(): void {}
  leaveUserSocketsFromRoom(): void {}
  disconnectUserSockets(): void {}
}

export class FakePresence implements MusicRoomPresencePort {
  readonly members = new Set<string>();
  add(channelId: string, userId: string): void {
    this.members.add(`${channelId}:${userId}`);
  }
  remove(channelId: string, userId: string): void {
    this.members.delete(`${channelId}:${userId}`);
  }
  isUserInRoom(channelId: string, userId: string): boolean {
    return this.members.has(`${channelId}:${userId}`);
  }
}

export class FakeProvider implements MusicProviderPort {
  readonly inspected: string[] = [];
  readonly downloaded: string[] = [];
  metadata = new Map<string, Partial<MusicTrackInspection>>();
  searchResults: MusicCandidate[] = [];
  inspectError?: Error;
  downloadError?: Error;
  onDownload?: (input: MusicDownloadInput) => Promise<void> | void;

  async search(query: string): Promise<MusicCandidate[]> {
    void query;
    return this.searchResults;
  }

  async inspect(
    trackId: string,
    _options?: { signal: AbortSignal },
  ): Promise<MusicTrackInspection> {
    this.inspected.push(trackId);
    if (this.inspectError) {
      throw this.inspectError;
    }
    const meta = this.metadata.get(trackId);
    return {
      trackId,
      title: meta?.title ?? `Title ${trackId}`,
      channelName: meta?.channelName ?? 'Artist',
      durationSec: meta?.durationSec ?? 180,
      thumbnailUrl: `https://i.ytimg.com/vi/${trackId}/mqdefault.jpg`,
      isLive: meta?.isLive ?? false,
      isAvailable: meta?.isAvailable ?? true,
      canonicalUrl: `https://www.youtube.com/watch?v=${trackId}`,
    };
  }

  async downloadAudio(input: MusicDownloadInput): Promise<MusicDownloadOutput> {
    this.downloaded.push(input.trackId);
    if (this.onDownload) {
      await this.onDownload(input);
    }
    if (input.signal.aborted) {
      throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    }
    if (this.downloadError) {
      throw this.downloadError;
    }
    const fileName = 'audio.m4a' as const;
    const filePath = path.join(input.stagingDir, fileName);
    const payload = Buffer.alloc(1024, 42);
    await writeFile(filePath, payload);
    return { filePath, mimeType: 'audio/mp4', sizeBytes: payload.length };
  }
}

export class FakeCache implements MusicAudioCachePort {
  readonly files = new Map<string, PreparedAudioFile>();
  readonly releasedRooms: Array<{ owner: string; evictUnleased?: boolean }> = [];
  readonly prepareCalls: string[] = [];
  readonly activePrepares = new Set<Promise<unknown>>();
  onPrepare?: (trackId: string, signal: AbortSignal) => Promise<void> | void;

  async prepare(input: {
    trackId: string;
    leaseOwnerId: string;
    durationSec: number;
    expectedDurationMs: number;
    signal: AbortSignal;
    download: (stagingDir: string, signal: AbortSignal) => Promise<MusicDownloadOutput>;
  }): Promise<PreparedAudioFile> {
    const task = (async (): Promise<PreparedAudioFile> => {
      this.prepareCalls.push(input.trackId);
      if (this.onPrepare) {
        await this.onPrepare(input.trackId, input.signal);
      }
      const existing = this.files.get(input.trackId);
      if (existing) {
        return existing;
      }
      const stagingDir = path.join(tmpdir(), `voxa-fake-cache-${randomUUID()}`);
      await mkdir(stagingDir, { recursive: true });
      const output = await input.download(stagingDir, input.signal);
      const prepared: PreparedAudioFile = {
        trackId: input.trackId,
        filePath: output.filePath,
        fileName: 'audio.m4a',
        mimeType: output.mimeType,
        sizeBytes: output.sizeBytes,
        durationSec: input.durationSec,
      };
      this.files.set(input.trackId, prepared);
      return prepared;
    })();
    this.activePrepares.add(task);
    try {
      return await task;
    } finally {
      this.activePrepares.delete(task);
    }
  }

  async resolve(trackId: string): Promise<PreparedAudioFile | null> {
    return this.files.get(trackId) ?? null;
  }
  acquireLease(): void {}
  releaseLease(): void {}
  async releaseRoom(leaseOwnerId: string, options?: { evictUnleased?: boolean }): Promise<void> {
    this.releasedRooms.push({ owner: leaseOwnerId, evictUnleased: options?.evictUnleased });
    if (options?.evictUnleased) {
      this.files.clear();
    }
  }
  async prune(): Promise<{ removedEntries: number; freedBytes: number }> {
    return { removedEntries: 0, freedBytes: 0 };
  }
}

export interface MusicHarness {
  clock: ReturnType<typeof fakeClock>;
  env: EnvConfig;
  store: InMemoryVoiceMusicStore;
  runtime: MusicRoomRuntimeRegistry;
  cache: FakeCache;
  provider: FakeProvider;
  realtime: FakeRealtime;
  presence: FakePresence;
  tokens: HmacStreamTokenService;
  orchestrator: MusicRoomOrchestrator;
  userProfiles: UserProfileReaderPort;
  flushPrepare(): Promise<void>;
}

export function createMusicHarness(options?: { playbackMode?: MusicPlaybackMode }): MusicHarness {
  const clock = fakeClock();
  const playbackMode = options?.playbackMode ?? 'client_sync';
  const env = fakeEnv({ MUSIC_PLAYBACK_MODE: playbackMode });
  const store = new InMemoryVoiceMusicStore();
  const runtime = new MusicRoomRuntimeRegistry(clock);
  const cache = new FakeCache();
  const provider = new FakeProvider();
  const realtime = new FakeRealtime();
  const presence = new FakePresence();
  const tokens = new HmacStreamTokenService(env, clock);
  const userProfiles: UserProfileReaderPort = {
    findPublicById: async (userId) => ({
      id: userId,
      username: 'user',
      displayName: 'Maria',
      avatarUrl: null,
      online: true,
    }),
    findPublicByIds: async () => new Map(),
  };
  const mapper = new MusicStateMapper(clock, tokens, env.MUSIC_MAX_QUEUE_SIZE, playbackMode);
  const orchestrator = new MusicRoomOrchestrator(
    new KeyedMusicLock(),
    store as VoiceMusicStatePort,
    runtime as MusicPlaybackRuntimePort,
    cache,
    provider,
    mapper,
    realtime,
    clock,
    presence,
    userProfiles,
    {
      maxQueueSize: env.MUSIC_MAX_QUEUE_SIZE,
      maxTrackDurationSec: env.MUSIC_MAX_TRACK_DURATION_SEC,
      maxAudioBytes: env.MUSIC_MAX_AUDIO_BYTES,
      metadataTimeoutMs: env.MUSIC_METADATA_TIMEOUT_MS,
      playbackMode,
    },
  );
  presence.add(CHANNEL_ID, USER_ID);
  return {
    clock,
    env,
    store,
    runtime,
    cache,
    provider,
    realtime,
    presence,
    tokens,
    orchestrator,
    userProfiles,
    flushPrepare: async () => {
      // Allow fire-and-forget prepareCurrent I/O and post-prepare room lock microtasks to settle.
      for (let round = 0; round < 5; round++) {
        while (cache.activePrepares.size > 0) {
          await Promise.allSettled([...cache.activePrepares]);
        }
        await new Promise((r) => setImmediate(r));
      }
    },
  };
}
