import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ErrorCode, HttpErrorResponse } from '@voxa/contracts';
import type { Response } from 'express';
import { DomainError } from '../../domain/errors/domain.error';

const ERROR_CODE_TO_HTTP_STATUS: Record<ErrorCode, number> = {
  UNAUTHORIZED: HttpStatus.UNAUTHORIZED,
  INVALID_CREDENTIALS: HttpStatus.UNAUTHORIZED,
  FORBIDDEN: HttpStatus.FORBIDDEN,
  VALIDATION_ERROR: HttpStatus.BAD_REQUEST,
  NOT_FOUND: HttpStatus.NOT_FOUND,
  CONFLICT: HttpStatus.CONFLICT,
  RATE_LIMIT_EXCEEDED: HttpStatus.TOO_MANY_REQUESTS,
  INVITE_LIMIT_REACHED: HttpStatus.CONFLICT,
  INTERNAL_SERVER_ERROR: HttpStatus.INTERNAL_SERVER_ERROR,
  USERNAME_TAKEN: HttpStatus.CONFLICT,
  EMAIL_TAKEN: HttpStatus.CONFLICT,
  GROUP_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVALID_INVITE_CODE: HttpStatus.NOT_FOUND,
  OWNER_CANNOT_LEAVE: HttpStatus.BAD_REQUEST,
  CHANNEL_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVALID_CHANNEL_TYPE: HttpStatus.BAD_REQUEST,
  CHANNEL_NAME_TAKEN: HttpStatus.CONFLICT,
  DM_SELF_NOT_ALLOWED: HttpStatus.BAD_REQUEST,
  CONVERSATION_NOT_FOUND: HttpStatus.NOT_FOUND,
  MESSAGE_NOT_FOUND: HttpStatus.NOT_FOUND,
  EMPTY_MESSAGE: HttpStatus.BAD_REQUEST,
  VOICE_ROOM_FULL: HttpStatus.CONFLICT,
  VOICE_NOT_IN_ROOM: HttpStatus.BAD_REQUEST,
  VOICE_PEER_NOT_IN_ROOM: HttpStatus.BAD_REQUEST,
  SCREEN_SHARE_ALREADY_ACTIVE: HttpStatus.CONFLICT,
  SCREEN_SHARE_NOT_OWNER: HttpStatus.FORBIDDEN,
  MEDIA_TOO_LARGE: HttpStatus.PAYLOAD_TOO_LARGE,
  MEDIA_UNSUPPORTED_TYPE: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
  MEDIA_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVALID_MEDIA_URL: HttpStatus.BAD_REQUEST,
  STICKER_NOT_FOUND: HttpStatus.NOT_FOUND,
  EMPTY_POST: HttpStatus.BAD_REQUEST,
  POST_NOT_FOUND: HttpStatus.NOT_FOUND,
  MUSIC_INVALID_URL: HttpStatus.BAD_REQUEST,
  MUSIC_INVALID_SEEK: HttpStatus.BAD_REQUEST,
  MUSIC_LIVESTREAM_UNSUPPORTED: HttpStatus.UNPROCESSABLE_ENTITY,
  MUSIC_TRACK_TOO_LONG: HttpStatus.UNPROCESSABLE_ENTITY,
  MUSIC_AUDIO_TOO_LARGE: HttpStatus.UNPROCESSABLE_ENTITY,
  MUSIC_TRACK_NOT_AVAILABLE: HttpStatus.UNPROCESSABLE_ENTITY,
  MUSIC_ALREADY_IN_QUEUE: HttpStatus.CONFLICT,
  MUSIC_QUEUE_FULL: HttpStatus.CONFLICT,
  MUSIC_NOT_PLAYING: HttpStatus.CONFLICT,
  MUSIC_AUDIO_NOT_READY: HttpStatus.CONFLICT,
  MUSIC_TRACK_NOT_FOUND: HttpStatus.NOT_FOUND,
  MUSIC_TRACK_NOT_IN_QUEUE: HttpStatus.NOT_FOUND,
  MUSIC_STREAM_TOKEN_INVALID: HttpStatus.UNAUTHORIZED,
  MUSIC_RANGE_NOT_SATISFIABLE: HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,
  MUSIC_PROVIDER_UNAVAILABLE: HttpStatus.SERVICE_UNAVAILABLE,
  SOUNDPAD_SOUND_NOT_FOUND: HttpStatus.NOT_FOUND,
  SOUNDPAD_AUDIO_TOO_LARGE: HttpStatus.PAYLOAD_TOO_LARGE,
  SOUNDPAD_UNSUPPORTED_TYPE: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
  SOUNDPAD_AUDIO_TOO_LONG: HttpStatus.UNPROCESSABLE_ENTITY,
  SOUNDPAD_INVALID_AUDIO: HttpStatus.UNPROCESSABLE_ENTITY,
  SOUNDPAD_COOLDOWN_ACTIVE: HttpStatus.TOO_MANY_REQUESTS,
  SOUNDPAD_LIMIT_REACHED: HttpStatus.CONFLICT,
  SOUNDPAD_STREAM_TOKEN_INVALID: HttpStatus.UNAUTHORIZED,
  SOUNDPAD_RANGE_NOT_SATISFIABLE: HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,
  USER_NOT_FOUND: HttpStatus.NOT_FOUND,
  SELF_FOLLOW_NOT_ALLOWED: HttpStatus.BAD_REQUEST,
  COMMENT_NOT_FOUND: HttpStatus.NOT_FOUND,
  EMPTY_COMMENT: HttpStatus.BAD_REQUEST,
  INVALID_EMBED_URL: HttpStatus.BAD_REQUEST,
  LINK_PREVIEW_UNAVAILABLE: HttpStatus.UNPROCESSABLE_ENTITY,
  SELF_CONNECTION_NOT_ALLOWED: HttpStatus.BAD_REQUEST,
  CONNECTION_NOT_FOUND: HttpStatus.NOT_FOUND,
  CONNECTION_REQUEST_COOLDOWN: HttpStatus.TOO_MANY_REQUESTS,
  DM_REQUEST_PENDING_ACCEPTANCE: HttpStatus.FORBIDDEN,
  DM_REQUEST_DECLINED: HttpStatus.FORBIDDEN,
  MEMBER_NOT_FOUND: HttpStatus.NOT_FOUND,
  CANNOT_MANAGE_OWNER: HttpStatus.FORBIDDEN,
  MEDIA_NOT_OWNED: HttpStatus.FORBIDDEN,
};

function mapHttpStatusToErrorCode(status: number): ErrorCode {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'VALIDATION_ERROR';
    case HttpStatus.UNAUTHORIZED:
      return 'UNAUTHORIZED';
    case HttpStatus.FORBIDDEN:
      return 'FORBIDDEN';
    case HttpStatus.NOT_FOUND:
      return 'NOT_FOUND';
    case HttpStatus.CONFLICT:
      return 'CONFLICT';
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return 'MEDIA_TOO_LARGE';
    case HttpStatus.UNSUPPORTED_MEDIA_TYPE:
      return 'MEDIA_UNSUPPORTED_TYPE';
    default:
      return 'INTERNAL_SERVER_ERROR';
  }
}

@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(DomainExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof DomainError) {
      const status =
        ERROR_CODE_TO_HTTP_STATUS[exception.code] ?? HttpStatus.BAD_REQUEST;
      const body: HttpErrorResponse = {
        error: {
          code: exception.code,
          message: exception.message,
          ...(exception.details ? { details: exception.details } : {}),
        },
      };
      response.status(status).json(body);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const rawResponse = exception.getResponse();
      const message =
        typeof rawResponse === 'string'
          ? rawResponse
          : typeof rawResponse === 'object' &&
              rawResponse !== null &&
              'message' in rawResponse
            ? Array.isArray((rawResponse as { message: unknown }).message)
              ? ((rawResponse as { message: string[] }).message).join('; ')
              : String((rawResponse as { message: unknown }).message)
            : exception.message;

      const body: HttpErrorResponse = {
        error: {
          code: mapHttpStatusToErrorCode(status),
          message,
        },
      };
      response.status(status).json(body);
      return;
    }

    this.logger.error(
      'Unhandled exception',
      exception instanceof Error ? exception.stack : String(exception),
    );
    const body: HttpErrorResponse = {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Ocorreu um erro interno inesperado.',
      },
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}
