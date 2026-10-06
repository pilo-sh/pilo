import type { DatabaseConfig } from '@pilo-platform/config';
import { createDatabaseConnection } from './database.js';
import { InstanceIdentityMismatchError } from './database.errors.js';
import type { Database } from './database.types.js';
import { instanceIdentity } from './instance-identity.schema.js';

async function recordedInstanceId(db: Database): Promise<string | undefined> {
  const [row] = await db.select({ instanceId: instanceIdentity.instanceId }).from(instanceIdentity);
  return row?.instanceId;
}

// Once recorded, the identity never changes: neither a different value nor its removal is
// accepted. An instance that never had one may still run without one (ADR-013 § 13).
function assertSameIdentity(recorded: string | undefined, configured: string | undefined): void {
  if (recorded === configured) {
    return;
  }
  if (recorded === undefined) {
    throw new InstanceIdentityMismatchError(
      'INSTANCE_ID is not recorded yet: the migration job records it before the API and the worker start',
    );
  }
  throw new InstanceIdentityMismatchError(
    configured === undefined
      ? `INSTANCE_ID is missing, but this instance is ${recorded}`
      : `INSTANCE_ID ${configured} does not match this instance's recorded identity ${recorded}`,
  );
}

async function withDatabase<T>(config: DatabaseConfig, work: (db: Database) => Promise<T>) {
  const { pool, db } = createDatabaseConnection({ ...config, poolMax: 1 });
  try {
    return await work(db);
  } finally {
    await pool.end();
  }
}

// Migration job (ADR-013 § 3): records the identity the first time it is configured, and
// refuses any other afterwards. Restoring a backup under another identifier is refused too:
// re-identifying an instance is a separate, explicit procedure.
export function recordInstanceIdentity(
  config: DatabaseConfig,
  instanceId: string | undefined,
): Promise<void> {
  return withDatabase(config, async (db) => {
    if (instanceId !== undefined) {
      await db.insert(instanceIdentity).values({ instanceId }).onConflictDoNothing();
    }
    assertSameIdentity(await recordedInstanceId(db), instanceId);
  });
}

// API and worker, before serving anything: fail closed when the configured identity is not the
// recorded one.
export function verifyInstanceIdentity(
  config: DatabaseConfig,
  instanceId: string | undefined,
): Promise<void> {
  return withDatabase(config, async (db) =>
    assertSameIdentity(await recordedInstanceId(db), instanceId),
  );
}
