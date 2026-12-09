import { setTimeout as sleep } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import type { DatabaseConfig, InstanceMode } from '@pilo/config';
import { INSTANCE_MODE_WAIT } from './database.constants.js';
import { createDatabaseConnection } from './database.js';
import { InstanceModeMismatchError } from './database.errors.js';
import type { Database, InstanceModeWait } from './database.types.js';
import { instanceMode } from './instance-mode.schema.js';

// The decision (#401): the worker runs only in the mode the API recorded. Its own configuration
// is never enough, in either direction: an operated instance whose worker was not told so would
// connect to private addresses (docs/SECURITY.md → Outbound connections), and nothing recorded
// says nothing about a database an operated API of an earlier release may have used.
export function assertInstanceMode(
  recorded: InstanceMode | undefined,
  configured: InstanceMode,
): void {
  if (recorded === configured) {
    return;
  }
  if (recorded === undefined) {
    throw new InstanceModeMismatchError(
      "The instance's mode is not recorded yet: the API records it when it starts. Start the API of this release, then the worker",
    );
  }
  throw new InstanceModeMismatchError(
    recorded === 'operated'
      ? 'This instance is operated, and the worker is not configured for it: set INSTANCE_MODE=operated on the worker'
      : 'The worker is configured for an operated instance (INSTANCE_MODE=operated or OPERATOR_API_KEY), and the API runs this instance as self-hosted: remove them from the worker, or set OPERATOR_API_KEY on the API',
  );
}

// The mode the API recorded, if any. Read by the worker on its own pool while it runs.
export async function readInstanceMode(db: Database): Promise<InstanceMode | undefined> {
  const [row] = await db.select({ mode: instanceMode.mode }).from(instanceMode);
  return row?.mode as InstanceMode | undefined;
}

async function withDatabase<T>(config: DatabaseConfig, work: (db: Database) => Promise<T>) {
  const { pool, db } = createDatabaseConnection({ ...config, poolMax: 1 });
  try {
    return await work(db);
  } finally {
    await pool.end();
  }
}

// API, before serving anything (#401): it is the process that knows the mode for sure (it holds
// the operator key or does not), so it is the one that records it, at every start. One statement:
// replicas starting together write the same row. Returns the mode recorded before, for the log.
export function recordInstanceMode(
  config: DatabaseConfig,
  mode: InstanceMode,
): Promise<InstanceMode | undefined> {
  return withDatabase(config, async (db) => {
    const previous = await readInstanceMode(db);
    await db
      .insert(instanceMode)
      .values({ mode })
      .onConflictDoUpdate({
        target: instanceMode.singleton,
        set: { mode, recordedAt: sql`now()` },
        setWhere: sql`${instanceMode.mode} <> ${mode}`,
      });
    return previous;
  });
}

// Worker, before consuming anything (#401): fails closed unless the API recorded the mode the
// worker is configured for. While nothing is recorded it waits for the API, which may be starting
// at the same time, then gives up.
export function verifyInstanceMode(
  config: DatabaseConfig,
  configured: InstanceMode,
  wait: InstanceModeWait = INSTANCE_MODE_WAIT,
): Promise<void> {
  return withDatabase(config, async (db) => {
    const deadline = Date.now() + wait.timeoutMs;
    let recorded = await readInstanceMode(db);
    while (recorded === undefined && Date.now() < deadline) {
      // oxlint-disable-next-line no-await-in-loop
      await sleep(wait.intervalMs);
      // oxlint-disable-next-line no-await-in-loop
      recorded = await readInstanceMode(db);
    }
    assertInstanceMode(recorded, configured);
  });
}
