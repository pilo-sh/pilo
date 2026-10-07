import { loadDatabaseConfig, loadInstanceId } from '@pilo-platform/config';
import {
  recordInstanceIdentity,
  runMigrations,
  verifyInstanceIdentityBeforeMigration,
} from '@pilo-platform/database';
import { installJobsSchema } from '@pilo-platform/jobs';
import { MIGRATE_SERVICE_NAME } from './migrate.constants.js';
import type { MigrateLogLevel } from './migrate.types.js';
import { safeError } from '@pilo-platform/redaction';

// One-shot migration runner (docs/DEPLOY.md → Migration job): executed once per release,
// before the API and workers are deployed. A non-zero exit code aborts the release.
function log(level: MigrateLogLevel, message: string, extra: Record<string, unknown> = {}): void {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      service: MIGRATE_SERVICE_NAME,
      message,
      ...extra,
    }),
  );
}

try {
  const config = loadDatabaseConfig();
  const instanceId = loadInstanceId();
  // An instance that already has an identity refuses another one before anything is applied
  // (ADR-013 § 3): the previous release keeps running on an untouched database.
  await verifyInstanceIdentityBeforeMigration(config, instanceId);
  log('info', 'Applying database migrations');
  await runMigrations(config);
  // pg-boss owns its schema: installed or upgraded here, never by API or worker replicas.
  await installJobsSchema(config.url);
  // The first identity is recorded once the schema holds it, then immutable.
  await recordInstanceIdentity(config, instanceId);
  log('info', 'Database migrations applied');
} catch (error) {
  log('error', 'Database migrations failed', {
    error: safeError(error),
  });
  process.exitCode = 1;
}
