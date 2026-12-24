import type { INestApplication } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { NextFunction, Request, Response } from 'express';
import type { ServerOptions } from 'socket.io';
import type { EnvConfig } from './shared/infrastructure/config/env.config';
import { createHttpRateLimiterMiddleware } from './shared/infrastructure/security/http-rate-limiter.middleware';
import { DomainExceptionFilter } from './shared/presentation/filters/domain-exception.filter';

class VoxaIoAdapter extends IoAdapter {
  constructor(
    app: INestApplication,
    private readonly allowedOrigins: string[],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      maxHttpBufferSize: 128 * 1024,
      cors: {
        origin: this.allowedOrigins.length > 0 ? this.allowedOrigins : false,
        credentials: true,
      },
    });
  }
}

export function configureApp(app: INestApplication, env: EnvConfig): void {
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  // Disable X-Powered-By header
  const httpInstance = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
    use?: (fn: (req: Request, res: Response, next: NextFunction) => void) => void;
  };
  httpInstance.disable?.('x-powered-by');

  // Global security headers middleware (SEC-06)
  httpInstance.use?.((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    const isHttps =
      req.secure ||
      req.headers['x-forwarded-proto'] === 'https' ||
      env.NODE_ENV === 'production';
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Global & route-specific HTTP rate limiting (SEC-04)
  httpInstance.use?.(createHttpRateLimiterMiddleware(env.RATE_LIMIT_ENABLED));

  app.enableCors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    credentials: true,
  });
  app.useWebSocketAdapter(new VoxaIoAdapter(app, allowedOrigins));
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new DomainExceptionFilter());
}
