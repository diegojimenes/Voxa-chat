import { createReadStream } from 'node:fs';
import {
  Controller,
  Get,
  Inject,
  Param,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  musicSearchQuerySchema,
  musicSearchResponseSchema,
  youTubeVideoIdSchema,
  type MusicRoomStateDto,
  type MusicSearchResponse,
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
import { GetMusicRoomStateUseCase } from '../application/use-cases/get-music-room-state.use-case';
import { SearchMusicUseCase } from '../application/use-cases/search-music.use-case';
import { StreamMusicAudioUseCase } from '../application/use-cases/stream-music-audio.use-case';
import type { StreamTokenServicePort } from '../domain/ports/stream-token.port';
import { STREAM_TOKEN_PORT } from '../domain/ports/stream-token.port';
import { resolveMusicStreamRange } from './music-stream.range';

const channelIdSchema = z.string().uuid('ID do canal invalido.');
const trackIdSchema = youTubeVideoIdSchema;

@Controller('music')
export class MusicController {
  constructor(
    @Inject(SearchMusicUseCase)
    private readonly searchMusic: SearchMusicUseCase,
    @Inject(GetMusicRoomStateUseCase)
    private readonly getRoomState: GetMusicRoomStateUseCase,
    @Inject(StreamMusicAudioUseCase)
    private readonly streamAudio: StreamMusicAudioUseCase,
    @Inject(STREAM_TOKEN_PORT)
    private readonly tokenPort: StreamTokenServicePort,
  ) {}

  @Get('search')
  @UseGuards(JwtAuthGuard)
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(musicSearchQuerySchema))
    query: { channelId: string; q: string },
  ): Promise<MusicSearchResponse> {
    const result = await this.searchMusic.execute({
      channelId: query.channelId,
      userId: user.userId,
      query: query.q,
    });
    return musicSearchResponseSchema.parse(result);
  }

  @Get('channels/:channelId/state')
  @UseGuards(JwtAuthGuard)
  async state(
    @CurrentUser() user: AuthenticatedUser,
    @Param('channelId', new ZodValidationPipe(channelIdSchema)) channelId: string,
  ): Promise<MusicRoomStateDto> {
    return this.getRoomState.execute(channelId, user.userId);
  }

  @Get('channels/:channelId/stream/:trackId')
  async stream(
    @Param('channelId') channelIdRaw: string,
    @Param('trackId') trackIdRaw: string,
    @Query('token') tokenRaw: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const channelParsed = channelIdSchema.safeParse(channelIdRaw);
    const trackParsed = trackIdSchema.safeParse(trackIdRaw);
    if (!channelParsed.success || !trackParsed.success) {
      throw new DomainError(
        'MUSIC_STREAM_TOKEN_INVALID',
        'Link de áudio inválido ou expirado.',
      );
    }
    const channelId = channelParsed.data;
    const trackId = trackParsed.data;

    this.tokenPort.verify(typeof tokenRaw === 'string' ? tokenRaw : '', {
      channelId,
      trackId,
    });

    const prepared = await this.streamAudio.execute(channelId, trackId);
    const rangeHeader = req.headers.range;
    let range;
    try {
      range = resolveMusicStreamRange(
        typeof rangeHeader === 'string' ? rangeHeader : undefined,
        prepared.sizeBytes,
      );
    } catch (error: unknown) {
      if (error instanceof DomainError && error.details?.contentRange) {
        res.setHeader('Content-Range', String(error.details.contentRange));
      }
      throw error;
    }

    const ext = prepared.fileName === 'audio.m4a' ? 'm4a' : 'webm';
    res.status(range.status);
    res.setHeader('Content-Type', prepared.mimeType);
    res.setHeader('Content-Length', String(range.length));
    res.setHeader('Accept-Ranges', 'bytes');
    if (range.status === 206) {
      res.setHeader(
        'Content-Range',
        `bytes ${range.start}-${range.end}/${prepared.sizeBytes}`,
      );
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="voxa-music-${trackId}.${ext}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const fileStream = createReadStream(prepared.filePath, {
      start: range.start,
      end: range.end,
    });
    res.on('close', () => {
      fileStream.destroy();
    });
    return new StreamableFile(fileStream);
  }
}
