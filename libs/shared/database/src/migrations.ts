import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { DatabaseConfig } from '@pilo-platform/config';
import { MIGRATIONS_FOLDER } from './database.constants.js';
import { createDatabaseConnection } from './database.js';

export async function runMigrations(config: DatabaseConfig): Promise<void> {
  const { pool, db } = createDatabaseConnection({ ...config, poolMax: 1 });
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}
