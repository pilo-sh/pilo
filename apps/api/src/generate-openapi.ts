import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadApiConfig } from '@pilo-platform/config';
import { createApp } from './app.js';
import { createOpenApiDocument } from './openapi.js';

// Writes the committed contract (apps/api/openapi.json); CI fails when it is out of date.
// No connection is opened: the pool connects lazily and no request is served.
const config = loadApiConfig({
  DATABASE_URL: 'postgres://openapi:openapi@localhost:5432/openapi',
  BFF_SERVICE_TOKEN: 'openapi-generation-placeholder-token',
  API_DOCS_ENABLED: 'false',
  LOG_LEVEL: 'error',
});
const app = await createApp(config);
const target = fileURLToPath(new URL('../openapi.json', import.meta.url));
writeFileSync(target, `${JSON.stringify(createOpenApiDocument(app), null, 2)}\n`);
await app.close();
