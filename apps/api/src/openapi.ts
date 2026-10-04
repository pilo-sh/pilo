import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('Pilo Platform API')
    .setDescription(
      'Internal API of the Pilo SaaS backend. Every business route requires the service bearer token.',
    )
    .setVersion('0.1.0')
    .addServer('https://api.platform.pilo.sh')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      description: 'Service token of the caller (BFF).',
    })
    .build();
  return SwaggerModule.createDocument(app, config);
}
