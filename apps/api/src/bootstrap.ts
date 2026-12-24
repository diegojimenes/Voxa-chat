import type { INestApplication } from '@nestjs/common';
import type { EnvConfig } from './shared/infrastructure/config/env.config';
import { DomainExceptionFilter } from './shared/presentation/filters/domain-exception.filter';

export function configureApp(app: INestApplication, env: EnvConfig): void {
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    credentials: true,
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new DomainExceptionFilter());
}
