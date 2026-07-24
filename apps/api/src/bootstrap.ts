import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { json, urlencoded, type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';

import { AppModule } from './app.module.js';
import { AuthCookieService } from './auth/cookie.service.js';
import { DomainError } from './common/domain-error.js';
import { GlobalExceptionFilter } from './common/global-exception.filter.js';
import { stageOneOpenApiSchemas } from './common/openapi-schemas.js';
import { assignRequestId } from './common/request-id.middleware.js';
import { APP_CONFIG, type AppConfig } from './config/app-config.js';

const API_PREFIX = 'api/v1';
const SWAGGER_PATH = 'api/docs';

export interface CreateApiApplicationOptions {
  logger?: false;
}

const mapInvalidJson: ErrorRequestHandler = (error, _request, _response, next) => {
  if (
    error instanceof SyntaxError &&
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    error.type === 'entity.parse.failed'
  ) {
    next(new DomainError('INVALID_JSON', 'Некорректный JSON', 400));
    return;
  }
  next(error);
};

export function configureApiApplication(app: INestApplication): void {
  const config = app.get<AppConfig>(APP_CONFIG);
  const cookies = app.get(AuthCookieService);
  const expressApplication = app.getHttpAdapter().getInstance() as Express;
  if (config.trustProxyHops > 0) {
    expressApplication.set('trust proxy', config.trustProxyHops);
  }
  app.use(assignRequestId);
  app.use(helmet());
  app.use(json({ limit: '100kb' }));
  app.use(mapInvalidJson);
  app.use(urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser(config.cookieSecret));
  app.enableCors({
    origin: config.webOrigin,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-csrf-token', 'x-request-id'],
  });
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
  app.useGlobalFilters(new GlobalExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Smart SEO API')
    .setDescription('REST API сервиса Smart SEO')
    .setVersion('1.0')
    .addCookieAuth(
      cookies.accessCookieName,
      {
        type: 'apiKey',
        in: 'cookie',
        name: cookies.accessCookieName,
      },
      'smartseo_access',
    )
    .addCookieAuth(
      cookies.refreshCookieName,
      {
        type: 'apiKey',
        in: 'cookie',
        name: cookies.refreshCookieName,
      },
      'smartseo_refresh',
    )
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  document.components ??= {};
  document.components.schemas = {
    ...document.components.schemas,
    ...stageOneOpenApiSchemas,
  };
  SwaggerModule.setup(SWAGGER_PATH, app, document);
}

export async function createApiApplication(
  options: CreateApiApplicationOptions = {},
): Promise<INestApplication> {
  const app = await NestFactory.create(
    AppModule,
    options.logger === false ? { logger: false, bodyParser: false } : { bodyParser: false },
  );
  configureApiApplication(app);
  return app;
}
