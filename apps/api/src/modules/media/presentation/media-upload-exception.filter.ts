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
export class MediaUploadExceptionFilter extends DomainExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost): void {
    if (exception instanceof PayloadTooLargeException) {
      super.catch(
        new DomainError(
          'MEDIA_TOO_LARGE',
          'O arquivo excede o limite maximo permitido (8 MB para GIF, 5 MB para imagem e 1 MB para figurinha).',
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
          'MEDIA_TOO_LARGE',
          'O arquivo excede o limite maximo permitido (8 MB para GIF, 5 MB para imagem e 1 MB para figurinha).',
        ),
        host,
      );
      return;
    }

    super.catch(exception, host);
  }
}
