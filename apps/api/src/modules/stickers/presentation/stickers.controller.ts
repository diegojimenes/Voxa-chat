import type { Readable } from 'node:stream';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  createStickerRequestSchema,
  stickerListQuerySchema,
  type CreateStickerRequestDto,
  type CreateStickerResponseDto,
  type StickerListQuery,
  type StickerListResponseDto,
} from '@voxa/contracts';
import type { Response } from 'express';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import { CreateStickerUseCase } from '../application/use-cases/create-sticker.use-case';
import { DeleteStickerUseCase } from '../application/use-cases/delete-sticker.use-case';
import { GetBuiltinStickerAssetUseCase } from '../application/use-cases/get-builtin-sticker-asset.use-case';
import { ListStickersUseCase } from '../application/use-cases/list-stickers.use-case';

const stickerIdParamSchema = z.string().uuid('ID da figurinha invalido.');

@Controller('stickers')
export class StickersController {
  constructor(
    @Inject(ListStickersUseCase)
    private readonly listStickers: ListStickersUseCase,
    @Inject(CreateStickerUseCase)
    private readonly createSticker: CreateStickerUseCase,
    @Inject(DeleteStickerUseCase)
    private readonly deleteSticker: DeleteStickerUseCase,
    @Inject(GetBuiltinStickerAssetUseCase)
    private readonly getBuiltinAsset: GetBuiltinStickerAssetUseCase,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(stickerListQuerySchema))
    query: StickerListQuery,
  ): Promise<StickerListResponseDto> {
    return this.listStickers.execute(user.userId, query.scope);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createStickerRequestSchema))
    body: CreateStickerRequestDto,
  ): Promise<CreateStickerResponseDto> {
    return this.createSticker.execute(user.userId, body);
  }

  @Delete(':stickerId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('stickerId', new ZodValidationPipe(stickerIdParamSchema)) stickerId: string,
  ): Promise<void> {
    await this.deleteSticker.execute(user.userId, stickerId);
  }

  @Get('assets/:filename')
  async serveBuiltinAsset(
    @Param('filename') filename: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const asset = await this.getBuiltinAsset.execute(filename);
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
