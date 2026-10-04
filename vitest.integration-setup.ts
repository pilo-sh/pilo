import type { TestProject } from 'vitest/node';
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
