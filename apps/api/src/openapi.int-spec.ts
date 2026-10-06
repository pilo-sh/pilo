import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { loadApiConfig } from '@pilo-platform/config';
import { describe, expect, it } from 'vitest';
import { OPENAPI_GENERATION_ENV } from './api.constants.js';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { createApp } from './app.js';
import { createOpenApiDocument } from './openapi.js';

describe('OpenAPI contract', () => {
  it('matches the committed apps/api/openapi.json (run `pnpm nx openapi api`)', async () => {
    const app = await createApp(loadApiConfig(OPENAPI_GENERATION_ENV), loadAdminTrustPolicy());
    const document = JSON.parse(JSON.stringify(createOpenApiDocument(app)));
    await app.close();
    const committed = JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'));
    expect(document).toEqual(committed);
  });
});
