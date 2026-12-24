import { Global, Module } from '@nestjs/common';
import {
  CLOCK_PORT,
  type ClockPort,
} from '../../shared/domain/ports/clock.port';
import {
  ID_GENERATOR_PORT,
  type IdGeneratorPort,
} from '../../shared/domain/ports/id-generator.port';
import { CleanupOrphanMediaUseCase } from './application/use-cases/cleanup-orphan-media.use-case';
import { GetMediaFileUseCase } from './application/use-cases/get-media-file.use-case';
import { UploadImageUseCase } from './application/use-cases/upload-image.use-case';
import {
  IMAGE_VALIDATOR_PORT,
  type ImageValidatorPort,
} from './domain/ports/image-validator.port';
import { MEDIA_ASSET_READER_PORT } from './domain/ports/media-asset-reader.port';
import {
  MEDIA_STORAGE_PORT,
  type MediaStoragePort,
} from './domain/ports/media-storage.port';
import {
  MEDIA_TOKEN_PORT,
  type MediaTokenPort,
} from './domain/ports/media-token.port';
import {
  MEDIA_ASSET_REPOSITORY,
  type MediaAssetRepository,
} from './domain/repositories/media-asset.repository';
import { MediaAssetReaderAdapter } from './infrastructure/persistence/media-asset-reader.adapter';
import { SqliteMediaAssetRepository } from './infrastructure/persistence/sqlite/sqlite-media-asset.repository';
import { HmacMediaTokenService } from './infrastructure/security/hmac-media-token.service';
import { LocalDiskMediaStorage } from './infrastructure/storage/local-disk-media.storage';
import { MagicBytesImageValidator } from './infrastructure/validation/magic-bytes-image.validator';
import { MediaController } from './presentation/media.controller';

@Global()
@Module({
  controllers: [MediaController],
  providers: [
    HmacMediaTokenService,
    {
      provide: MEDIA_TOKEN_PORT,
      useExisting: HmacMediaTokenService,
    },
    {
      provide: MEDIA_ASSET_REPOSITORY,
      useClass: SqliteMediaAssetRepository,
    },
    {
      provide: MEDIA_STORAGE_PORT,
      useClass: LocalDiskMediaStorage,
    },
    {
      provide: IMAGE_VALIDATOR_PORT,
      useClass: MagicBytesImageValidator,
    },
    {
      provide: MEDIA_ASSET_READER_PORT,
      useClass: MediaAssetReaderAdapter,
    },
    {
      provide: UploadImageUseCase,
      inject: [
        MEDIA_ASSET_REPOSITORY,
        MEDIA_STORAGE_PORT,
        IMAGE_VALIDATOR_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
        MEDIA_TOKEN_PORT,
      ],
      useFactory: (
        mediaAssets: MediaAssetRepository,
        mediaStorage: MediaStoragePort,
        imageValidator: ImageValidatorPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
        mediaTokens: MediaTokenPort,
      ) =>
        new UploadImageUseCase(
          mediaAssets,
          mediaStorage,
          imageValidator,
          ids,
          clock,
          mediaTokens,
        ),
    },
    {
      provide: GetMediaFileUseCase,
      inject: [MEDIA_ASSET_REPOSITORY, MEDIA_STORAGE_PORT],
      useFactory: (
        mediaAssets: MediaAssetRepository,
        mediaStorage: MediaStoragePort,
      ) => new GetMediaFileUseCase(mediaAssets, mediaStorage),
    },
    {
      provide: CleanupOrphanMediaUseCase,
      inject: [MEDIA_ASSET_REPOSITORY, MEDIA_STORAGE_PORT, CLOCK_PORT],
      useFactory: (
        mediaAssets: MediaAssetRepository,
        mediaStorage: MediaStoragePort,
        clock: ClockPort,
      ) => new CleanupOrphanMediaUseCase(mediaAssets, mediaStorage, clock),
    },
  ],
  exports: [MEDIA_STORAGE_PORT, MEDIA_ASSET_READER_PORT, MEDIA_TOKEN_PORT],
})
export class MediaModule {}
