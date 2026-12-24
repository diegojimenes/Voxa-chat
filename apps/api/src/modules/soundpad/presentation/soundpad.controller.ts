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
  createSoundpadSoundMetadataSchema,
  createSoundpadSoundResponseSchema,
  SOUNDPAD_MAX_SIZE_BYTES,
  soundpadListQuerySchema,
  soundpadListResponseSchema,
  type CreateSoundpadSoundResponseDto,
  type SoundpadListResponseDto,
} from '@voxa/contracts';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../../shared/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../shared/presentation/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../../shared/presentation/pipes/zod-validation.pipe';
import {
  TOKEN_SERVICE_PORT,
  type TokenServicePort,
} from '../../auth/domain/ports/token-service.port';
import { DeleteSoundpadSoundUseCase } from '../application/use-cases/delete-soundpad-sound.use-case';
import { GetBuiltinSoundpadAssetUseCase } from '../application/use-cases/get-builtin-soundpad-asset.use-case';
import { ListSoundpadSoundsUseCase } from '../application/use-cases/list-soundpad-sounds.use-case';
import { StreamSoundpadAudioUseCase } from '../application/use-cases/stream-soundpad-audio.use-case';
import { UploadSoundpadSoundUseCase } from '../application/use-cases/upload-soundpad-sound.use-case';
import { resolveSoundpadAudioRange } from './soundpad-audio.range';
import { SoundpadUploadExceptionFilter } from './soundpad-upload-exception.filter';

interface UploadedAudioFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

const soundIdSchema = z.string().uuid('ID do som inválido.');

@Controller('soundpad')
export class SoundpadController {
  constructor(
    @Inject(ListSoundpadSoundsUseCase)
    private readonly listSounds: ListSoundpadSoundsUseCase,
    @Inject(UploadSoundpadSoundUseCase)
    private readonly uploadSound: UploadSoundpadSoundUseCase,
    @Inject(DeleteSoundpadSoundUseCase)
    private readonly deleteSound: DeleteSoundpadSoundUseCase,
    @Inject(StreamSoundpadAudioUseCase)
    private readonly streamAudio: StreamSoundpadAudioUseCase,
    @Inject(GetBuiltinSoundpadAssetUseCase)
    private readonly getBuiltinAsset: GetBuiltinSoundpadAssetUseCase,
    @Inject(TOKEN_SERVICE_PORT)
    private readonly tokenService: TokenServicePort,
  ) {}

  @Get('sounds')
  @UseGuards(JwtAuthGuard)
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(soundpadListQuerySchema))
    query: { scope: 'all' | 'official' | 'mine' },
  ): Promise<SoundpadListResponseDto> {
    const result = await this.listSounds.execute(user.userId, query.scope);
    return soundpadListResponseSchema.parse(result);
  }

  @Post('sounds')
  @UseGuards(JwtAuthGuard)
  @UseFilters(SoundpadUploadExceptionFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: SOUNDPAD_MAX_SIZE_BYTES },
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: UploadedAudioFile,
    @Body() rawBody?: Record<string, unknown>,
  ): Promise<CreateSoundpadSoundResponseDto> {
    const parsed = createSoundpadSoundMetadataSchema.safeParse({
      label: typeof rawBody?.label === 'string' ? rawBody.label : '',
      emoji: typeof rawBody?.emoji === 'string' ? rawBody.emoji : undefined,
    });
    if (!parsed.success) {
      throw new DomainError(
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Dados do som inválidos.',
      );
    }

    const created = await this.uploadSound.execute(user.userId, file, parsed.data);
    return createSoundpadSoundResponseSchema.parse(created);
  }

  @Delete('sounds/:soundId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('soundId', new ZodValidationPipe(soundIdSchema)) soundId: string,
  ): Promise<void> {
    await this.deleteSound.execute(user.userId, soundId);
  }

  @Get('sounds/:soundId/audio')
  async stream(
    @Param('soundId') soundIdRaw: string,
    @Query('token') tokenRaw: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const parsedId = soundIdSchema.safeParse(soundIdRaw);
    if (!parsedId.success) {
      throw new DomainError(
        'SOUNDPAD_STREAM_TOKEN_INVALID',
        'Link de áudio do Soundpad inválido ou expirado.',
      );
    }

    let authenticatedUserId: string | undefined;
    if (!tokenRaw) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        const jwt = authHeader.slice(7).trim();
        const verified = jwt ? await this.tokenService.verify(jwt) : null;
        if (!verified) {
          throw new DomainError('UNAUTHORIZED', 'Token de autenticação inválido.');
        }
        authenticatedUserId = verified.sub;
      }
    }

    const meta = await this.streamAudio.resolveForStream({
      soundId: parsedId.data,
      token: typeof tokenRaw === 'string' ? tokenRaw : undefined,
      authenticatedUserId,
    });

    const rangeHeader = req.headers.range;
    let range;
    try {
      range = resolveSoundpadAudioRange(
        typeof rangeHeader === 'string' ? rangeHeader : undefined,
        meta.sizeBytes,
      );
    } catch (error: unknown) {
      if (error instanceof DomainError && error.details?.contentRange) {
        res.setHeader('Content-Range', String(error.details.contentRange));
      }
      throw error;
    }

    res.status(range.status);
    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('Content-Length', String(range.length));
    res.setHeader('Accept-Ranges', 'bytes');
    if (range.status === 206) {
      res.setHeader(
        'Content-Range',
        `bytes ${range.start}-${range.end}/${meta.sizeBytes}`,
      );
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="soundpad-${meta.soundId}.${meta.extension}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const stream = (await this.streamAudio.openStream(meta.storageKey, {
      start: range.start,
      end: range.end,
    })) as Readable;
    res.on('close', () => {
      stream.destroy();
    });
    return new StreamableFile(stream);
  }

  @Get('assets/:filename')
  async serveAsset(
    @Param('filename') filename: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const info = await this.getBuiltinAsset.stat(filename);
    const rangeHeader = req.headers.range;
    let range;
    try {
      range = resolveSoundpadAudioRange(
        typeof rangeHeader === 'string' ? rangeHeader : undefined,
        info.sizeBytes,
      );
    } catch (error: unknown) {
      if (error instanceof DomainError && error.details?.contentRange) {
        res.setHeader('Content-Range', String(error.details.contentRange));
      }
      throw error;
    }

    res.status(range.status);
    res.setHeader('Content-Type', info.mimeType);
    res.setHeader('Content-Length', String(range.length));
    res.setHeader('Accept-Ranges', 'bytes');
    if (range.status === 206) {
      res.setHeader(
        'Content-Range',
        `bytes ${range.start}-${range.end}/${info.sizeBytes}`,
      );
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Disposition', `inline; filename="${info.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const stream = (await this.getBuiltinAsset.openStream(info.filename, {
      start: range.start,
      end: range.end,
    })) as Readable;
    res.on('close', () => {
      stream.destroy();
    });
    return new StreamableFile(stream);
  }
}
