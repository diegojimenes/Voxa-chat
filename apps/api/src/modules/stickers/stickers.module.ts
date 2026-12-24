import { Global, Module } from '@nestjs/common';
import {
  CLOCK_PORT,
  type ClockPort,
} from '../../shared/domain/ports/clock.port';
import {
  ID_GENERATOR_PORT,
  type IdGeneratorPort,
} from '../../shared/domain/ports/id-generator.port';
import {
  MEDIA_ASSET_READER_PORT,
  type MediaAssetReaderPort,
} from '../media/domain/ports/media-asset-reader.port';
import {
  MEDIA_STORAGE_PORT,
  type MediaStoragePort,
} from '../media/domain/ports/media-storage.port';
import { CreateStickerUseCase } from './application/use-cases/create-sticker.use-case';
import { DeleteStickerUseCase } from './application/use-cases/delete-sticker.use-case';
import { GetBuiltinStickerAssetUseCase } from './application/use-cases/get-builtin-sticker-asset.use-case';
import { ListStickersUseCase } from './application/use-cases/list-stickers.use-case';
import {
  BUILTIN_STICKER_ASSETS_PORT,
  type BuiltinStickerAssetsPort,
} from './domain/ports/builtin-sticker-assets.port';
import { STICKER_READER_PORT } from './domain/ports/sticker-reader.port';
import {
  STICKER_REPOSITORY,
  type StickerRepository,
} from './domain/repositories/sticker.repository';
import { LocalStickerAssetsReader } from './infrastructure/assets/local-sticker-assets.reader';
import { OfficialStickerPackSeeder } from './infrastructure/catalog/official-sticker-pack.seeder';
import { SqliteStickerRepository } from './infrastructure/persistence/sqlite/sqlite-sticker.repository';
import { StickerReaderAdapter } from './infrastructure/persistence/sticker-reader.adapter';
import { StickersController } from './presentation/stickers.controller';

@Global()
@Module({
  controllers: [StickersController],
  providers: [
    {
      provide: STICKER_REPOSITORY,
      useClass: SqliteStickerRepository,
    },
    {
      provide: BUILTIN_STICKER_ASSETS_PORT,
      useClass: LocalStickerAssetsReader,
    },
    {
      provide: STICKER_READER_PORT,
      useClass: StickerReaderAdapter,
    },
    OfficialStickerPackSeeder,
    {
      provide: ListStickersUseCase,
      inject: [
        STICKER_REPOSITORY,
        MEDIA_ASSET_READER_PORT,
        BUILTIN_STICKER_ASSETS_PORT,
      ],
      useFactory: (
        stickers: StickerRepository,
        mediaAssets: MediaAssetReaderPort,
        builtinAssets: BuiltinStickerAssetsPort,
      ) => new ListStickersUseCase(stickers, mediaAssets, builtinAssets),
    },
    {
      provide: CreateStickerUseCase,
      inject: [
        STICKER_REPOSITORY,
        MEDIA_ASSET_READER_PORT,
        BUILTIN_STICKER_ASSETS_PORT,
        ID_GENERATOR_PORT,
        CLOCK_PORT,
      ],
      useFactory: (
        stickers: StickerRepository,
        mediaAssets: MediaAssetReaderPort,
        builtinAssets: BuiltinStickerAssetsPort,
        ids: IdGeneratorPort,
        clock: ClockPort,
      ) =>
        new CreateStickerUseCase(
          stickers,
          mediaAssets,
          builtinAssets,
          ids,
          clock,
        ),
    },
    {
      provide: DeleteStickerUseCase,
      inject: [
        STICKER_REPOSITORY,
        MEDIA_ASSET_READER_PORT,
        MEDIA_STORAGE_PORT,
      ],
      useFactory: (
        stickers: StickerRepository,
        mediaAssets: MediaAssetReaderPort,
        mediaStorage: MediaStoragePort,
      ) => new DeleteStickerUseCase(stickers, mediaAssets, mediaStorage),
    },
    {
      provide: GetBuiltinStickerAssetUseCase,
      inject: [BUILTIN_STICKER_ASSETS_PORT],
      useFactory: (builtinAssets: BuiltinStickerAssetsPort) =>
        new GetBuiltinStickerAssetUseCase(builtinAssets),
    },
  ],
  exports: [STICKER_READER_PORT],
})
export class StickersModule {}
