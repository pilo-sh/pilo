import type { TestProject } from 'vitest/node';
import {
  DEFAULT_APPLICATION_ID,
  TENANT_SETTINGS,
} from './libs/shared/database/src/database.constants.js';
import { createDatabaseConnection } from './libs/shared/database/src/database.js';
import { runMigrations } from './libs/shared/database/src/migrations.js';
import { installJobsSchema } from './libs/shared/jobs/src/pg-boss-jobs.js';
import { startTestMailpit } from './libs/shared/testing/src/mailpit.js';
import { startTestPostgres } from './libs/shared/testing/src/postgres.js';

// Starts a real PostgreSQL (migrated exactly as the migration runner does in a release) and a
// real SMTP test server, shared by every integration test file.
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [postgres, mailpit] = await Promise.all([startTestPostgres(), startTestMailpit()]);
  await runMigrations({ url: postgres.url, poolMax: 1 });
  await installJobsSchema(postgres.url);
  await defaultApplicationForFixtures(postgres.url);
  project.provide('databaseUrl', postgres.url);
  project.provide('mailpit', {
    smtpHost: mailpit.smtpHost,
    smtpPort: mailpit.smtpPort,
    apiUrl: mailpit.apiUrl,
  });
  return async () => {
    await Promise.all([postgres.stop(), mailpit.stop()]);
  };
}

// Tests insert their fixtures with plain SQL, outside any application: the test database gives
// such connections the default application (#324). The application's own pool never relies on
// it: outside any application it empties the setting, so routes, jobs and repositories still
// fail closed in tests. Databases created by tests themselves have no such setting.
async function defaultApplicationForFixtures(url: string): Promise<void> {
  const { pool } = createDatabaseConnection({ url, poolMax: 1 });
  try {
    const { rows } = await pool.query<{ name: string }>('select current_database() as name');
    await pool.query(
      `alter database "${rows[0]?.name}" set ${TENANT_SETTINGS.applicationId} = '${DEFAULT_APPLICATION_ID}'`,
    );
  } finally {
    await pool.end();
  }
}
