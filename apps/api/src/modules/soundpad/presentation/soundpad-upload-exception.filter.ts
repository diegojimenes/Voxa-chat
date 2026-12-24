import {
  ArgumentsHost,
  Catch,
  PayloadTooLargeException,
} from '@nestjs/common';
import { DomainError } from '../../../shared/domain/errors/domain.error';
import { DomainExceptionFilter } from '../../../shared/presentation/filters/domain-exception.filter';

interface MulterLikeError {
  name?: string;
  code?: string;
  message?: string;
}

@Catch()
export class SoundpadUploadExceptionFilter extends DomainExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost): void {
    if (exception instanceof PayloadTooLargeException) {
      super.catch(
        new DomainError(
          'SOUNDPAD_AUDIO_TOO_LARGE',
          'O arquivo de áudio excede o limite de 2 MB.',
        ),
        host,
      );
      return;
    }

    const maybeMulter = exception as MulterLikeError | null;
    if (
      maybeMulter &&
      typeof maybeMulter === 'object' &&
      maybeMulter.code === 'LIMIT_FILE_SIZE'
    ) {
      super.catch(
        new DomainError(
          'SOUNDPAD_AUDIO_TOO_LARGE',
          'O arquivo de áudio excede o limite de 2 MB.',
        ),
        host,
      );
      return;
    }

    super.catch(exception, host);
  }
}
