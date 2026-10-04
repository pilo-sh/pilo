import 'reflect-metadata';
import { loadApiConfig } from '@pilo-platform/config';
import { createApp } from './app.js';

// Migrations are never run from here: the migration runner (tools/migrate) is a separate
// one-shot process (docs/DEPLOY.md).
async function bootstrap(): Promise<void> {
  const config = loadApiConfig();
  const app = await createApp(config);
  await app.listen(config.port);
}

await bootstrap();
