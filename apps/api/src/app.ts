import { ConsoleLogger, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { apiReference } from '@scalar/nestjs-api-reference';
import type { Request, Response } from 'express';
import { type ApiConfig, LOG_LEVELS } from '@pilo-platform/config';
import {
  API_DOCS_PATH,
  API_GLOBAL_PREFIX,
  OPENAPI_JSON_PATH,
  UNVERSIONED_ROUTES,
} from './api.constants.js';
import { AppModule } from './app.module.js';
import { createOpenApiDocument } from './openapi.js';
import { requestIdMiddleware } from './request-id.js';

export async function createApp(config: ApiConfig): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    // Payment providers sign the raw body of their webhooks (billing).
    rawBody: true,
    logger: new ConsoleLogger({
      json: config.nodeEnv === 'production',
      logLevels: LOG_LEVELS.slice(0, LOG_LEVELS.indexOf(config.logLevel) + 1),
    }),
  });
  app.disable('x-powered-by');
  app.setGlobalPrefix(API_GLOBAL_PREFIX, { exclude: UNVERSIONED_ROUTES });
  app.use(requestIdMiddleware);
  app.enableShutdownHooks();

  if (config.apiDocsEnabled) {
    const document = createOpenApiDocument(app);
    app.use(OPENAPI_JSON_PATH, (_request: Request, response: Response) => response.json(document));
    app.use(API_DOCS_PATH, apiReference({ content: document }));
  }
  return app;
}
