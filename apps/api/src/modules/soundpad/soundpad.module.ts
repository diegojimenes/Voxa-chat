import { Module } from '@nestjs/common';
import { CLOCK_PORT, type ClockPort } from '../../shared/domain/ports/clock.port';
import {
  ID_GENERATOR_PORT,
  type IdGeneratorPort,
} from '../../shared/domain/ports/id-generator.port';
import {
  REALTIME_EMITTER_PORT,
  type RealtimeEmitterPort,
} from '../../shared/domain/ports/realtime-emitter.port';
import {
  ENV_CONFIG,
  type EnvConfig,
} from '../../shared/infrastructure/config/env.config';
import {
  USER_PROFILE_READER_PORT,
  type UserProfileReaderPort,
} from '../auth/domain/ports/user-profile-reader.port';
import { VoiceModule } from '../voice/voice.module';
import { SoundpadDtoMapper } from './application/services/soundpad-dto.mapper';
import { CleanupEmptyRoomSoundpadUseCase } from './application/use-cases/cleanup-empty-room-soundpad.use-case';
import { DeleteSoundpadSoundUseCase } from './application/use-cases/delete-soundpad-sound.use-case';
import { GetBuiltinSoundpadAssetUseCase } from './application/use-cases/get-builtin-soundpad-asset.use-case';
import { ListSoundpadSoundsUseCase } from './application/use-cases/list-soundpad-sounds.use-case';
import { PlaySoundpadSoundUseCase } from './application/use-cases/play-soundpad-sound.use-case';
import { StreamSoundpadAudioUseCase } from './application/use-cases/stream-soundpad-audio.use-case';
import { UploadSoundpadSoundUseCase } from './application/use-cases/upload-soundpad-sound.use-case';
import {
  BUILTIN_SOUNDPAD_ASSETS_PORT,
  type BuiltinSoundpadAssetsPort,
} from './domain/ports/builtin-soundpad-assets.port';
import {
  SOUNDPAD_AUDIO_STORAGE_PORT,
  type SoundpadAudioStoragePort,
} from './domain/ports/soundpad-audio-storage.port';
import {
  SOUNDPAD_AUDIO_VALIDATOR_PORT,
  type SoundpadAudioValidatorPort,
} from './domain/ports/soundpad-audio-validator.port';
import {
  SOUNDPAD_COOLDOWN_PORT,
  type SoundpadCooldownPort,
} from './domain/ports/soundpad-cooldown.port';
import {
  SOUNDPAD_ROOM_PRESENCE_PORT,
  type SoundpadRoomPresencePort,
} from './domain/ports/soundpad-room-presence.port';
import {
  SOUNDPAD_STREAM_TOKEN_PORT,
  type SoundpadStreamTokenPort,
} from './domain/ports/soundpad-stream-token.port';
import {
  SOUNDPAD_SOUND_REPOSITORY,
  type SoundpadSoundRepository,
} from './domain/repositories/soundpad-sound.repository';
import { LocalSoundpadAssetsReader } from './infrastructure/assets/local-soundpad-assets.reader';
import { OfficialSoundpadPackSeeder } from './infrastructure/catalog/official-soundpad-pack.seeder';
import { SqliteSoundpadSoundRepository } from './infrastructure/persistence/sqlite/sqlite-soundpad-sound.repository';
import { HmacSoundpadTokenService } from './infrastructure/security/hmac-soundpad-token.service';
import { InMemorySoundpadCooldownStore } from './infrastructure/state/in-memory-soundpad-cooldown.store';
import { LocalDiskSoundpadStorage } from './infrastructure/storage/local-disk-soundpad.storage';
import { MagicBytesAudioValidator } from './infrastructure/validation/magic-bytes-audio.validator';
import { SoundpadRoomLifecycleListener } from './infrastructure/voice/soundpad-room-lifecycle.listener';
import { SoundpadVoiceRoomPresenceAdapter } from './infrastructure/voice/soundpad-voice-room-presence.adapter';
import { SoundpadController } from './presentation/soundpad.controller';
import { SoundpadWsHandler } from './presentation/soundpad.ws-handler';

@Module({
  imports: [VoiceModule],
  controllers: [SoundpadController],
  providers: [
    LocalSoundpadAssetsReader,
    OfficialSoundpadPackSeeder,
    SqliteSoundpadSoundRepository,
    HmacSoundpadTokenService,
    InMemorySoundpadCooldownStore,
    LocalDiskSoundpadStorage,
    MagicBytesAudioValidator,
    SoundpadVoiceRoomPresenceAdapter,
    {
      provide: BUILTIN_SOUNDPAD_ASSETS_PORT,
      useExisting: LocalSoundpadAssetsReader,
    },
    {
      provide: SOUNDPAD_SOUND_REPOSITORY,
      useExisting: SqliteSoundpadSoundRepository,
    },
    {
      provide: SOUNDPAD_STREAM_TOKEN_PORT,
      useExisting: HmacSoundpadTokenService,
    },
    {
      provide: SOUNDPAD_COOLDOWN_PORT,
      useExisting: InMemorySoundpadCooldownStore,
    },
    {
      provide: SOUNDPAD_AUDIO_STORAGE_PORT,
      useExisting: LocalDiskSoundpadStorage,
    },
    {
      provide: SOUNDPAD_AUDIO_VALIDATOR_PORT,
      useExisting: MagicBytesAudioValidator,
    },
    {
      provide: SOUNDPAD_ROOM_PRESENCE_PORT,
      useExisting: SoundpadVoiceRoomPresenceAdapter,
    },
    {
      provide: SoundpadDtoMapper,
      inject: [SOUNDPAD_STREAM_TOKEN_PORT],
      useFactory: (tokens: SoundpadStreamTokenPort) => new SoundpadDtoMapper(tokens),
    },
    {
      provide: ListSoundpadSoundsUseCase,
      inject: [SOUNDPAD_SOUND_REPOSITORY, SoundpadDtoMapper, ENV_CONFIG],
      useFactory: (
        repository: SoundpadSoundRepository,
        mapper: SoundpadDtoMapper,
        env: EnvConfig,
      ) =>
        new ListSoundpadSoundsUseCase(
          repository,
          mapper,
          env.SOUNDPAD_MAX_SOUNDS_PER_USER,
          env.SOUNDPAD_COOLDOWN_MS,
        ),
    },
    {
      provide: UploadSoundpadSoundUseCase,
      inject: [
        SOUNDPAD_SOUND_REPOSITORY,
        SOUNDPAD_AUDIO_VALIDATOR_PORT,
        SOUNDPAD_AUDIO_STORAGE_PORT,
        SoundpadDtoMapper,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
        ENV_CONFIG,
      ],
      useFactory: (
        repository: SoundpadSoundRepository,
        validator: SoundpadAudioValidatorPort,
        storage: SoundpadAudioStoragePort,
        mapper: SoundpadDtoMapper,
        idGenerator: IdGeneratorPort,
        clock: ClockPort,
        env: EnvConfig,
      ) =>
        new UploadSoundpadSoundUseCase(
          repository,
          validator,
          storage,
          mapper,
          idGenerator,
          clock,
          env.SOUNDPAD_MAX_SOUNDS_PER_USER,
        ),
    },
    {
      provide: DeleteSoundpadSoundUseCase,
      inject: [SOUNDPAD_SOUND_REPOSITORY, SOUNDPAD_AUDIO_STORAGE_PORT],
      useFactory: (
        repository: SoundpadSoundRepository,
        storage: SoundpadAudioStoragePort,
      ) => new DeleteSoundpadSoundUseCase(repository, storage),
    },
    {
      provide: PlaySoundpadSoundUseCase,
      inject: [
        SOUNDPAD_ROOM_PRESENCE_PORT,
        SOUNDPAD_SOUND_REPOSITORY,
        SOUNDPAD_COOLDOWN_PORT,
        SoundpadDtoMapper,
        REALTIME_EMITTER_PORT,
        USER_PROFILE_READER_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
        ENV_CONFIG,
      ],
      useFactory: (
        presence: SoundpadRoomPresencePort,
        repository: SoundpadSoundRepository,
        cooldown: SoundpadCooldownPort,
        mapper: SoundpadDtoMapper,
        realtime: RealtimeEmitterPort,
        userProfiles: UserProfileReaderPort,
        idGenerator: IdGeneratorPort,
        clock: ClockPort,
        env: EnvConfig,
      ) =>
        new PlaySoundpadSoundUseCase(
          presence,
          repository,
          cooldown,
          mapper,
          realtime,
          userProfiles,
          idGenerator,
          clock,
          env.SOUNDPAD_COOLDOWN_MS,
        ),
    },
    {
      provide: StreamSoundpadAudioUseCase,
      inject: [
        SOUNDPAD_SOUND_REPOSITORY,
        SOUNDPAD_AUDIO_STORAGE_PORT,
        SOUNDPAD_STREAM_TOKEN_PORT,
        SOUNDPAD_ROOM_PRESENCE_PORT,
      ],
      useFactory: (
        repository: SoundpadSoundRepository,
        storage: SoundpadAudioStoragePort,
        tokens: SoundpadStreamTokenPort,
        presence: SoundpadRoomPresencePort,
      ) => new StreamSoundpadAudioUseCase(repository, storage, tokens, presence),
    },
    {
      provide: GetBuiltinSoundpadAssetUseCase,
      inject: [BUILTIN_SOUNDPAD_ASSETS_PORT],
      useFactory: (assets: BuiltinSoundpadAssetsPort) =>
        new GetBuiltinSoundpadAssetUseCase(assets),
    },
    {
      provide: CleanupEmptyRoomSoundpadUseCase,
      inject: [SOUNDPAD_COOLDOWN_PORT],
      useFactory: (cooldown: SoundpadCooldownPort) =>
        new CleanupEmptyRoomSoundpadUseCase(cooldown),
    },
    SoundpadRoomLifecycleListener,
    SoundpadWsHandler,
  ],
})
export class SoundpadModule {}
