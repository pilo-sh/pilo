import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { IssueSetupToken } from '@pilo/admins';
import { loadApiConfig } from '@pilo/config';
import { verifyInstanceIdentity } from '@pilo/database';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { CONSOLE_ROUTE } from './api.constants.js';
import { createApp } from './app.js';
import { runProcess } from '@pilo/logging';

// Migrations are never run from here: the migration runner (tools/migrate) is a separate
// one-shot process (docs/DEPLOY.md).
async function bootstrap(): Promise<void> {
  const config = loadApiConfig();
  // Fail closed before serving anything if the configured identity is not this instance's.
  await verifyInstanceIdentity(config.database, config.instanceId);
  const app = await createApp(config, loadAdminTrustPolicy());
  await announceSetupToken(app.get(IssueSetupToken), config.consoleHost, config.setupToken);
  await app.listen(config.port);
}

// First run (ADR-015 § 4): while the instance has no admin, the owner is created in the console
// with a one-time token only the logs show. Written at warn level: shown unless LOG_LEVEL is
// error or fatal.
// The link leads to the console's first-run page, the token after its `#`: browsers never send a
// fragment, so the token stays out of every request line and proxy log.
// A token set in SETUP_TOKEN (#318) works too; its value is never logged.
async function announceSetupToken(
  issue: IssueSetupToken,
  consoleHost: string | undefined,
  configured: string | undefined,
): Promise<void> {
  const issued = await issue.execute(configured);
  if (issued !== null) {
    // With CONSOLE_HOST set, the console lives at the root of that host (#323).
    const page =
      consoleHost === undefined ? `/${CONSOLE_ROUTE}/setup` : `https://${consoleHost}/setup`;
    const logger = new Logger('Setup');
    logger.warn(
      `No admin yet. Create the owner account at ${page}#${issued.token} (on the console's host)`,
    );
    if (issued.configuredAccepted) {
      logger.warn(`The token set in SETUP_TOKEN is accepted too, at ${page}#<SETUP_TOKEN>`);
    }
  }
}

await runProcess('Api', bootstrap);
