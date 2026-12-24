import type { Readable } from 'node:stream';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  MAX_GIF_SIZE_BYTES,
  mediaPurposeSchema,
  type MediaUploadResponseDto,
} from '@voxa/contracts';
import type { Response } from 'express';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { GetMediaFileUseCase } from '../application/use-cases/get-media-file.use-case';
import { UploadImageUseCase } from '../application/use-cases/upload-image.use-case';
import { MediaUploadExceptionFilter } from './media-upload-exception.filter';

interface UploadedImageFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@Controller('media')
export class MediaController {
  constructor(
    @Inject(UploadImageUseCase)
    private readonly uploadImage: UploadImageUseCase,
    @Inject(GetMediaFileUseCase)
    private readonly getMediaFile: GetMediaFileUseCase,
  ) {}

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @UseFilters(MediaUploadExceptionFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_GIF_SIZE_BYTES },
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: UploadedImageFile,
    @Query('purpose') queryPurpose?: string,
    @Body('purpose') bodyPurpose?: string,
  ): Promise<MediaUploadResponseDto> {
    const rawPurpose = queryPurpose ?? bodyPurpose ?? 'feed';
    const parsedPurpose = mediaPurposeSchema.safeParse(rawPurpose);
    if (!parsedPurpose.success) {
      throw new DomainError(
        'VALIDATION_ERROR',
        'Finalidade de midia invalida. Use feed, chat ou sticker.',
      );
    }

    return this.uploadImage.execute(user.userId, file, parsedPurpose.data);
  }

  @Get('*key')
  async serve(
    @Param('key') rawKey: string | string[],
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const normalizedKey = Array.isArray(rawKey) ? rawKey.join('/') : rawKey;
    const stored = await this.getMediaFile.execute(normalizedKey);

    res.setHeader('Content-Type', stored.mimeType);
    res.setHeader('Content-Length', String(stored.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    return new StreamableFile(stored.stream as Readable);
  }
}
