import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module.js';

const API_PREFIX = 'api/v1';
const SWAGGER_PATH = 'api/docs';

export interface CreateApiApplicationOptions {
  logger?: false;
}

export function configureApiApplication(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Smart SEO API')
    .setDescription('REST API сервиса Smart SEO')
    .setVersion('1.0')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(SWAGGER_PATH, app, document);
}

export async function createApiApplication(
  options: CreateApiApplicationOptions = {},
): Promise<INestApplication> {
  const app = await NestFactory.create(
    AppModule,
    options.logger === false ? { logger: false } : {},
  );
  configureApiApplication(app);
  return app;
}
