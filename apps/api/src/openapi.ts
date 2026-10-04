import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { API_VERSION, OPENAPI_SERVER_URL, OPENAPI_VERSION } from './api.constants.js';

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion(OPENAPI_VERSION)
    .setTitle('Pilo Platform API')
    .setDescription(
      'Internal API of the Pilo SaaS backend. Every business route requires the service bearer token.',
    )
    .setVersion(API_VERSION)
    .addServer(OPENAPI_SERVER_URL)
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      description: 'Service token of the caller (BFF).',
    })
    .build();
  return SwaggerModule.createDocument(app, config);
}
