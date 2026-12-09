import 'reflect-metadata';
import { IssueSetupToken } from '@pilo/admins';
import { loadApiConfig } from '@pilo/config';
import { recordInstanceMode, verifyInstanceIdentity } from '@pilo/database';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { createApp } from './app.js';
import { announceFirstRun } from './first-run.js';
import { announceInstanceMode } from './instance-mode.js';
import { runProcess } from '@pilo/logging';

// Migrations are never run from here: the migration runner (tools/migrate) is a separate
// one-shot process (docs/DEPLOY.md).
async function bootstrap(): Promise<void> {
  const config = loadApiConfig();
  // Fail closed before serving anything if the configured identity is not this instance's.
  await verifyInstanceIdentity(config.database, config.instanceId);
  // The API knows for sure who runs the instance (it holds the operator key or does not): it
  // records it before serving anything, and the worker runs in that mode or not at all (#401).
  announceInstanceMode(await recordInstanceMode(config.database, config.instanceMode), config);
  const app = await createApp(config, loadAdminTrustPolicy());
  await announceFirstRun(app.get(IssueSetupToken), config);
  await app.listen(config.port);
}

await runProcess('Api', bootstrap);
