import { loadDatabaseConfig } from '@pilo-platform/config';
import { runMigrations } from '@pilo-platform/database';

// One-shot migration runner (docs/DEPLOY.md → Database migrations): executed once per release,
// before the API and workers are deployed. A non-zero exit code aborts the release.
function log(level: 'info' | 'error', message: string, extra: Record<string, unknown> = {}): void {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      service: 'migrate',
      message,
      ...extra,
    }),
  );
}

try {
  log('info', 'Applying database migrations');
  await runMigrations(loadDatabaseConfig());
  log('info', 'Database migrations applied');
} catch (error) {
  log('error', 'Database migrations failed', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
}
