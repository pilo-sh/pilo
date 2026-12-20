import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { type ApiConfig, LOG_LEVELS } from '@pilo/config';
import { RedactingLogger } from '@pilo/logging';
import { IMAGE_CONTENT_TYPES, IMAGE_MAX_BYTES } from '@pilo/images';
import { ApiDocs } from './api-docs.js';
import { API_GLOBAL_PREFIX, UNVERSIONED_ROUTES } from './api.constants.js';
import { AppModule } from './app.module.js';
import type { AdminTrustPolicy } from './api.types.js';
import { createOpenApiDocument } from './openapi.js';
import { consoleAtRoot } from './console-root.js';
import { requestIdMiddleware } from './request-id.js';

export async function createApp(
  config: ApiConfig,
  adminTrustPolicy: AdminTrustPolicy,
): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.forRoot(config, adminTrustPolicy),
    {
      // Payment providers sign the raw body of their webhooks (billing).
      rawBody: true,
      // Every log line is redacted before it is written (#70).
      logger: new RedactingLogger({
        json: config.nodeEnv === 'production',
        logLevels: LOG_LEVELS.slice(0, LOG_LEVELS.indexOf(config.logLevel) + 1),
      }),
    },
  );
  app.disable('x-powered-by');
  // An organization logo or an account avatar is uploaded as the image itself (ADR-026, ADR-027): read raw, within its limit, so
  // that a larger body is refused before it is read.
  app.useBodyParser('raw', { type: [...IMAGE_CONTENT_TYPES], limit: IMAGE_MAX_BYTES });
  app.setGlobalPrefix(API_GLOBAL_PREFIX, { exclude: UNVERSIONED_ROUTES });
  // The only middlewares outside Nest's routing: every route is a controller route, behind the
  // instance guard (route-declarations spec). The second only rewrites a console page request
  // to the console's route.
  app.use(requestIdMiddleware);
  app.use(consoleAtRoot(config.consoleHost));
  app.enableShutdownHooks();

  if (config.apiDocsEnabled) {
    app.get(ApiDocs).publish(createOpenApiDocument(app));
  }
  return app;
}
