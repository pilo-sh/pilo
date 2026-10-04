import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { ADMIN_SECURITY_SCHEME, API_KEY_SECURITY_SCHEME } from '@pilo-platform/http';
import { API_VERSION, OPENAPI_VERSION } from './api.constants.js';

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion(OPENAPI_VERSION)
    .setTitle('Platform API')
    .setDescription(
      'API of a Platform instance. `/v1/admin/*` routes require the instance admin secret; other `/v1` routes require an API key created through `POST /v1/admin/api-keys`.',
    )
    .setVersion(API_VERSION)
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        description: 'Instance admin secret (injected by Pilo).',
      },
      ADMIN_SECURITY_SCHEME,
    )
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', description: 'API key (`sk_…`) of the runtime API.' },
      API_KEY_SECURITY_SCHEME,
    )
    .build();
  return SwaggerModule.createDocument(app, config);
}
