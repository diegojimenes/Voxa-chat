import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { ENV_CONFIG, type EnvConfig } from './shared/infrastructure/config/env.config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const env = app.get<EnvConfig>(ENV_CONFIG);
  configureApp(app, env);

  await app.listen(env.PORT, env.HOST);
  const logger = new Logger('Bootstrap');
  logger.log(`Voxa API listening on http://${env.HOST}:${env.PORT}/api/v1`);
}

void bootstrap();
