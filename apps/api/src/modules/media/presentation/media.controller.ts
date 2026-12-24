import path from 'node:path';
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
  Req,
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
import type { Request, Response } from 'express';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import {
  TOKEN_SERVICE_PORT,
  type TokenServicePort,
} from '../../auth/domain/ports/token-service.port';
import { GetMediaFileUseCase } from '../application/use-cases/get-media-file.use-case';
import { UploadImageUseCase } from '../application/use-cases/upload-image.use-case';
import {
  MEDIA_TOKEN_PORT,
  type MediaTokenPort,
} from '../domain/ports/media-token.port';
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
    @Inject(MEDIA_TOKEN_PORT)
    private readonly mediaTokens: MediaTokenPort,
    @Inject(TOKEN_SERVICE_PORT)
    private readonly tokenService: TokenServicePort,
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
        'Finalidade de midia invalida. Use feed, chat, sticker, avatar ou space.',
      );
    }

    return this.uploadImage.execute(user.userId, file, parsedPurpose.data);
  }

  @Get('*key')
  async serve(
    @Param('key') rawKey: string | string[],
    @Query('token') queryToken: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const normalizedKey = (Array.isArray(rawKey) ? rawKey.join('/') : rawKey)
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');

    let authorized = false;
    if (typeof queryToken === 'string' && queryToken.trim().length > 0) {
      authorized = this.mediaTokens.verify(queryToken.trim(), normalizedKey);
    }

    if (!authorized) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const jwt = authHeader.slice('Bearer '.length).trim();
        const verified = jwt ? await this.tokenService.verify(jwt) : null;
        if (verified) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      throw new DomainError(
        'UNAUTHORIZED',
        'Autenticacao necessaria para acessar esta midia.',
      );
    }

    const stored = await this.getMediaFile.execute(normalizedKey);
    const safeFilename = path.basename(normalizedKey).replace(/[^a-zA-Z0-9._-]/g, '_');

    res.setHeader('Content-Type', stored.mimeType);
    res.setHeader('Content-Length', String(stored.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    // Signed media URLs remain private, while allowing the Tauri shell to load them.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');

    return new StreamableFile(stored.stream as Readable);
  }
}
