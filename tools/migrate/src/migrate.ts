import { loadDatabaseConfig } from '@pilo-platform/config';
import { runMigrations } from '@pilo-platform/database';
import { installJobsSchema } from '@pilo-platform/jobs';
import { MIGRATE_SERVICE_NAME } from './migrate.constants.js';
import type { MigrateLogLevel } from './migrate.types.js';

// One-shot migration runner (docs/DEPLOY.md → Database migrations): executed once per release,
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
  log('info', 'Applying database migrations');
  await runMigrations(config);
  // pg-boss owns its schema: installed or upgraded here, never by API or worker replicas.
  await installJobsSchema(config.url);
  log('info', 'Database migrations applied');
} catch (error) {
  log('error', 'Database migrations failed', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
}
