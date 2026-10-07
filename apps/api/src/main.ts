import 'reflect-metadata';
import { loadApiConfig } from '@pilo-platform/config';
import { verifyInstanceIdentity } from '@pilo-platform/database';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { createApp } from './app.js';
import { runProcess } from '@pilo-platform/logging';

// Migrations are never run from here: the migration runner (tools/migrate) is a separate
// one-shot process (docs/DEPLOY.md).
async function bootstrap(): Promise<void> {
  const config = loadApiConfig();
  // Fail closed before serving anything if the configured identity is not this instance's.
  await verifyInstanceIdentity(config.database, config.instanceId);
  const app = await createApp(config, loadAdminTrustPolicy());
  await app.listen(config.port);
}

await runProcess('Api', bootstrap);
