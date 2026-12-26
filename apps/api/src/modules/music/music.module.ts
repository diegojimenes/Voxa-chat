import { Module } from '@nestjs/common';
import { CLOCK_PORT, type ClockPort } from '../../shared/domain/ports/clock.port';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../shared/domain/ports/realtime-emitter.port';
import { ENV_CONFIG, type EnvConfig } from '../../shared/infrastructure/config/env.config';
import {
  USER_PROFILE_READER_PORT,
  type UserProfileReaderPort,
} from '../auth/domain/ports/user-profile-reader.port';
import { VoiceModule } from '../voice/voice.module';
import { AddMusicToQueueUseCase } from './application/use-cases/add-music-to-queue.use-case';
import { CleanupEmptyRoomMusicUseCase } from './application/use-cases/cleanup-empty-room-music.use-case';
import { GetMusicRoomStateUseCase } from './application/use-cases/get-music-room-state.use-case';
import { HandleTrackEndedUseCase } from './application/use-cases/handle-track-ended.use-case';
import { PauseMusicUseCase } from './application/use-cases/pause-music.use-case';
import { RemoveMusicFromQueueUseCase } from './application/use-cases/remove-music-from-queue.use-case';
import { ResumeMusicUseCase } from './application/use-cases/resume-music.use-case';
import { SearchMusicUseCase } from './application/use-cases/search-music.use-case';
import { SeekMusicUseCase } from './application/use-cases/seek-music.use-case';
import { SkipMusicUseCase } from './application/use-cases/skip-music.use-case';
import { StopMusicUseCase } from './application/use-cases/stop-music.use-case';
import { StreamMusicAudioUseCase } from './application/use-cases/stream-music-audio.use-case';
import { KeyedMusicLock } from './application/services/keyed-music-lock';
import { MusicRoomOrchestrator } from './application/services/music-room.orchestrator';
import { MusicStateMapper } from './application/services/music-state.mapper';
import { MUSIC_AUDIO_CACHE_PORT } from './domain/ports/music-audio-cache.port';
import { MUSIC_PLAYBACK_RUNTIME_PORT } from './domain/ports/music-playback-runtime.port';
import {
  MUSIC_PROVIDER_PORT,
  type MusicProviderPort,
} from './domain/ports/music-provider.port';
import { MUSIC_ROOM_PRESENCE_PORT } from './domain/ports/music-room-presence.port';
import { STREAM_TOKEN_PORT } from './domain/ports/stream-token.port';
import { VOICE_MUSIC_STATE_PORT } from './domain/ports/voice-music-state.port';
import { LocalDiskMusicAudioCache } from './infrastructure/cache/local-disk-music-audio.cache';
import { FastYouTubeMetadataMusicProvider } from './infrastructure/provider/fast-youtube-metadata-music.provider';
import { YtDlpMusicProvider } from './infrastructure/provider/yt-dlp-music.provider';
import { MusicRoomRuntimeRegistry } from './infrastructure/runtime/music-room-runtime.registry';
import { HmacStreamTokenService } from './infrastructure/security/hmac-stream-token.service';
import { InMemoryVoiceMusicStore } from './infrastructure/state/in-memory-voice-music.store';
import { MusicRoomLifecycleListener } from './infrastructure/voice/music-room-lifecycle.listener';
import { VoiceRoomPresenceAdapter } from './infrastructure/voice/voice-room-presence.adapter';
import { MusicController } from './presentation/music.controller';
import { MusicWsHandler } from './presentation/music.ws-handler';

@Module({
  imports: [VoiceModule],
  controllers: [MusicController],
  providers: [
    InMemoryVoiceMusicStore,
    {
      provide: VOICE_MUSIC_STATE_PORT,
      useExisting: InMemoryVoiceMusicStore,
    },
    YtDlpMusicProvider,
    FastYouTubeMetadataMusicProvider,
    {
      provide: MUSIC_PROVIDER_PORT,
      useExisting: FastYouTubeMetadataMusicProvider,
    },
    {
      provide: MUSIC_AUDIO_CACHE_PORT,
      useClass: LocalDiskMusicAudioCache,
    },
    {
      provide: MUSIC_ROOM_PRESENCE_PORT,
      useClass: VoiceRoomPresenceAdapter,
    },
    {
      provide: STREAM_TOKEN_PORT,
      useClass: HmacStreamTokenService,
    },
    MusicRoomRuntimeRegistry,
    {
      provide: MUSIC_PLAYBACK_RUNTIME_PORT,
      useExisting: MusicRoomRuntimeRegistry,
    },
    KeyedMusicLock,
    {
      provide: MusicStateMapper,
      inject: [CLOCK_PORT, STREAM_TOKEN_PORT, ENV_CONFIG],
      useFactory: (
        clock: ClockPort,
        tokens: HmacStreamTokenService,
        env: EnvConfig,
      ) => new MusicStateMapper(clock, tokens, env.MUSIC_MAX_QUEUE_SIZE, env.MUSIC_PLAYBACK_MODE),
    },
    {
      provide: MusicRoomOrchestrator,
      inject: [
        KeyedMusicLock,
        VOICE_MUSIC_STATE_PORT,
        MUSIC_PLAYBACK_RUNTIME_PORT,
        MUSIC_AUDIO_CACHE_PORT,
        MUSIC_PROVIDER_PORT,
        MusicStateMapper,
        REALTIME_EMITTER_PORT,
        CLOCK_PORT,
        MUSIC_ROOM_PRESENCE_PORT,
        USER_PROFILE_READER_PORT,
        ENV_CONFIG,
      ],
      useFactory: (
        lock: KeyedMusicLock,
        store: InMemoryVoiceMusicStore,
        runtime: MusicRoomRuntimeRegistry,
        cache: LocalDiskMusicAudioCache,
        provider: MusicProviderPort,
        mapper: MusicStateMapper,
        realtime: RealtimeEmitterPort,
        clock: ClockPort,
        presence: VoiceRoomPresenceAdapter,
        userProfiles: UserProfileReaderPort,
        env: EnvConfig,
      ) =>
        new MusicRoomOrchestrator(
          lock,
          store,
          runtime,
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
            playbackMode: env.MUSIC_PLAYBACK_MODE,
          },
        ),
    },
    {
      provide: GetMusicRoomStateUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new GetMusicRoomStateUseCase(orchestrator),
    },
    {
      provide: SearchMusicUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new SearchMusicUseCase(orchestrator),
    },
    {
      provide: AddMusicToQueueUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new AddMusicToQueueUseCase(orchestrator),
    },
    {
      provide: PauseMusicUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new PauseMusicUseCase(orchestrator),
    },
    {
      provide: ResumeMusicUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new ResumeMusicUseCase(orchestrator),
    },
    {
      provide: SeekMusicUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new SeekMusicUseCase(orchestrator),
    },
    {
      provide: SkipMusicUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new SkipMusicUseCase(orchestrator),
    },
    {
      provide: RemoveMusicFromQueueUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new RemoveMusicFromQueueUseCase(orchestrator),
    },
    {
      provide: StopMusicUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new StopMusicUseCase(orchestrator),
    },
    {
      provide: HandleTrackEndedUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new HandleTrackEndedUseCase(orchestrator),
    },
    {
      provide: CleanupEmptyRoomMusicUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new CleanupEmptyRoomMusicUseCase(orchestrator),
    },
    {
      provide: StreamMusicAudioUseCase,
      inject: [MusicRoomOrchestrator],
      useFactory: (orchestrator: MusicRoomOrchestrator) =>
        new StreamMusicAudioUseCase(orchestrator),
    },
    MusicRoomLifecycleListener,
    MusicWsHandler,
  ],
  exports: [
    GetMusicRoomStateUseCase,
    SearchMusicUseCase,
    AddMusicToQueueUseCase,
    PauseMusicUseCase,
    ResumeMusicUseCase,
    SeekMusicUseCase,
    SkipMusicUseCase,
    RemoveMusicFromQueueUseCase,
    StopMusicUseCase,
    HandleTrackEndedUseCase,
    CleanupEmptyRoomMusicUseCase,
    StreamMusicAudioUseCase,
  ],
})
export class MusicModule {}
