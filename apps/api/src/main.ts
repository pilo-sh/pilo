import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { IssueSetupToken } from '@pilo-platform/admins';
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
  await announceSetupToken(app.get(IssueSetupToken));
  await app.listen(config.port);
}

// First run (ADR-015 § 4): while the instance has no admin, the owner is created in the console
// with a one-time token only the logs show. Written at warn level: shown unless LOG_LEVEL is
// error or fatal.
async function announceSetupToken(issue: IssueSetupToken): Promise<void> {
  const token = await issue.execute();
  if (token !== null) {
    new Logger('Setup').warn(
      `No admin yet. Open the console and create the owner account with this setup token: ${token}`,
    );
  }
}

await runProcess('Api', bootstrap);
