import { Global, Module } from '@nestjs/common';
import { GetLocalGifAssetUseCase } from './application/use-cases/get-local-gif-asset.use-case';
import { SearchGifsUseCase } from './application/use-cases/search-gifs.use-case';
import {
  GIF_PROVIDER_PORT,
  type GifProviderPort,
} from './domain/ports/gif-provider.port';
import {
  LOCAL_GIF_ASSETS_PORT,
  type LocalGifAssetsPort,
} from './domain/ports/local-gif-assets.port';
import { LocalGifAssetsReader } from './infrastructure/assets/local-gif-assets.reader';
import { CompositeGifProvider } from './infrastructure/providers/composite-gif.provider';
import { GifsController } from './presentation/gifs.controller';

@Global()
@Module({
  controllers: [GifsController],
  providers: [
    {
      provide: GIF_PROVIDER_PORT,
      useClass: CompositeGifProvider,
    },
    {
      provide: LOCAL_GIF_ASSETS_PORT,
      useClass: LocalGifAssetsReader,
    },
    {
      provide: SearchGifsUseCase,
      inject: [GIF_PROVIDER_PORT],
      useFactory: (gifProvider: GifProviderPort) =>
        new SearchGifsUseCase(gifProvider),
    },
    {
      provide: GetLocalGifAssetUseCase,
      inject: [LOCAL_GIF_ASSETS_PORT],
      useFactory: (localGifAssets: LocalGifAssetsPort) =>
        new GetLocalGifAssetUseCase(localGifAssets),
    },
  ],
  exports: [GIF_PROVIDER_PORT],
})
export class GifsModule {}
