import type { TestProject } from 'vitest/node';
import { runMigrations } from './libs/shared/database/src/migrations.js';
import { startTestPostgres } from './libs/shared/testing/src/postgres.js';

// Starts a real PostgreSQL and applies the versioned migrations, exactly as the migration
// runner does in a release.
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const postgres = await startTestPostgres();
  await runMigrations({ url: postgres.url, poolMax: 1 });
  project.provide('databaseUrl', postgres.url);
  return () => postgres.stop();
}
