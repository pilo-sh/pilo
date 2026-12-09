import { Logger } from '@nestjs/common';
import type { IssueSetupToken } from '@pilo/admins';
import type { ApiConfig } from '@pilo/config';
import { CONSOLE_ROUTE } from './api.constants.js';

// First run (ADR-015 § 4): while the instance has no admin, the owner is created in the console
// with a one-time token only the logs show. Written at warn level: shown unless LOG_LEVEL is
// error or fatal.
// The link leads to the console's first-run page, the token after its `#`: browsers never send a
// fragment, so the token stays out of every request line and proxy log.
// A token set in SETUP_TOKEN (#318) works too; its value is never logged.
// An operated instance has no first run (ADR-022 § 8): no token is issued for it, and the routes
// that would take one do not exist there.
export async function announceFirstRun(
  issue: Pick<IssueSetupToken, 'execute'>,
  config: Pick<ApiConfig, 'instanceMode' | 'consoleHost' | 'setupToken'>,
  logger: Pick<Logger, 'warn'> = new Logger('Setup'),
): Promise<void> {
  if (config.instanceMode === 'operated') {
    return;
  }
  const issued = await issue.execute(config.setupToken);
  if (issued !== null) {
    // With CONSOLE_HOST set, the console lives at the root of that host (#323).
    const page =
      config.consoleHost === undefined
        ? `/${CONSOLE_ROUTE}/setup`
        : `https://${config.consoleHost}/setup`;
    logger.warn(
      `No admin yet. Create the owner account at ${page}#${issued.token} (on the console's host)`,
    );
    if (issued.configuredAccepted) {
      logger.warn(`The token set in SETUP_TOKEN is accepted too, at ${page}#<SETUP_TOKEN>`);
    }
  }
}
