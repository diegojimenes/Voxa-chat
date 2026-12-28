import type { Readable } from 'node:stream';
import {
  Controller,
  Get,
  Inject,
  Param,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  gifSearchQuerySchema,
  type GifSearchQuery,
  type GifSearchResponseDto,
} from '@voxa/contracts';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { GetLocalGifAssetUseCase } from '../application/use-cases/get-local-gif-asset.use-case';
import { SearchGifsUseCase } from '../application/use-cases/search-gifs.use-case';

@Controller('gifs')
export class GifsController {
  constructor(
    @Inject(SearchGifsUseCase)
    private readonly searchGifs: SearchGifsUseCase,
    @Inject(GetLocalGifAssetUseCase)
    private readonly getLocalGifAsset: GetLocalGifAssetUseCase,
  ) {}

  @Get('search')
  @UseGuards(JwtAuthGuard)
  async search(
    @Query(new ZodValidationPipe(gifSearchQuerySchema)) query: GifSearchQuery,
  ): Promise<GifSearchResponseDto> {
    return this.searchGifs.execute(query.q, query.limit);
  }

  @Get('assets/:filename')
  async serveLocalAsset(
    @Param('filename') filename: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const asset = await this.getLocalGifAsset.execute(filename);
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Content-Length', String(asset.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return new StreamableFile(asset.stream as Readable);
  }
}
