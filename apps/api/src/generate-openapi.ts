import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadApiConfig } from '@pilo-platform/config';
import { OPENAPI_GENERATION_ENV } from './api.constants.js';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { createApp } from './app.js';
import { createOpenApiDocument } from './openapi.js';

// Writes the committed contract (apps/api/openapi.json); CI fails when it is out of date.
async function generateOpenApi(): Promise<void> {
  const app = await createApp(loadApiConfig(OPENAPI_GENERATION_ENV), loadAdminTrustPolicy());
  const target = fileURLToPath(new URL('../openapi.json', import.meta.url));
  writeFileSync(target, `${JSON.stringify(createOpenApiDocument(app), null, 2)}\n`);
  await app.close();
}

await generateOpenApi();
