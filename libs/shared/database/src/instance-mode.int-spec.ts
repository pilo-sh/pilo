import { Pool } from 'pg';
import { closePool, testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InstanceModeMismatchError } from './database.errors.js';
import { recordInstanceIdentity } from './instance-identity.js';
import { recordInstanceMode, verifyInstanceMode } from './instance-mode.js';
import { runMigrations } from './migrations.js';

const config = (name: string) => {
  const url = new URL(testDatabaseUrl());
  url.pathname = `/${name}`;
  return { url: url.toString(), poolMax: 1 };
};

// A worker that finds nothing recorded looks again every 20 ms, and gives up after 300 ms.
const WAIT = { timeoutMs: 300, intervalMs: 20 };
const LONG_WAIT = { timeoutMs: 10_000, intervalMs: 20 };

async function recorded(name: string): Promise<unknown[]> {
  const pool = new Pool({ connectionString: config(name).url, max: 1 });
  try {
    return (await pool.query('select mode from instance_mode')).rows;
  } finally {
    await closePool(pool);
  }
}

// Who runs the instance, recorded by its API and obeyed by its worker (ADR-022 § 8, #401), on
// databases of their own: each is an instance at one moment of its life.
describe('instance mode', () => {
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  const databases = [
    'mode_first',
    'mode_self_hosted',
    'mode_becomes_operated',
    'mode_stops_operated',
    'mode_replicas',
    'mode_worker_first',
    'mode_earlier_release',
    'mode_row',
  ];

  beforeAll(async () => {
    for (const name of databases) {
      // oxlint-disable-next-line no-await-in-loop
      await admin.query(`create database ${name}`);
      // oxlint-disable-next-line no-await-in-loop
      await runMigrations(config(name));
    }
  });

  afterAll(async () => {
    for (const name of databases) {
      // oxlint-disable-next-line no-await-in-loop
      await admin.query(`drop database if exists ${name} with (force)`);
    }
    await admin.end();
  });

  it('first deployment: the migration job records nothing, the API records, the worker obeys', async () => {
    const instance = config('mode_first');
    // The migration job knows the identity, never the mode.
    await recordInstanceIdentity(instance, 'ins_mode');
    expect(await recorded('mode_first')).toEqual([]);

    expect(await recordInstanceMode(instance, 'operated')).toBeUndefined();
    await verifyInstanceMode(instance, 'operated', WAIT);
    // The worker that was not told: refused, with the variable to set.
    await expect(verifyInstanceMode(instance, 'self-hosted', WAIT)).rejects.toThrow(
      /set INSTANCE_MODE=operated on the worker/,
    );
  });

  it('self-hosted, nothing set anywhere: the API records it and the worker starts', async () => {
    const instance = config('mode_self_hosted');
    await recordInstanceMode(instance, 'self-hosted');
    await verifyInstanceMode(instance, 'self-hosted', WAIT);
    await expect(verifyInstanceMode(instance, 'operated', WAIT)).rejects.toThrow(
      InstanceModeMismatchError,
    );
  });

  it('an instance that becomes operated: its worker left as it was no longer starts', async () => {
    const instance = config('mode_becomes_operated');
    await recordInstanceMode(instance, 'self-hosted');
    await verifyInstanceMode(instance, 'self-hosted', WAIT);

    // The API restarts with its operator key, and says what the instance was before.
    expect(await recordInstanceMode(instance, 'operated')).toBe('self-hosted');
    await expect(verifyInstanceMode(instance, 'self-hosted', WAIT)).rejects.toThrow(
      /set INSTANCE_MODE=operated on the worker/,
    );
    await verifyInstanceMode(instance, 'operated', WAIT);
    expect(await recorded('mode_becomes_operated')).toEqual([{ mode: 'operated' }]);
  });

  it('an instance that stops being operated: its worker still told operated no longer starts', async () => {
    const instance = config('mode_stops_operated');
    await recordInstanceMode(instance, 'operated');
    await verifyInstanceMode(instance, 'operated', WAIT);

    expect(await recordInstanceMode(instance, 'self-hosted')).toBe('operated');
    await expect(verifyInstanceMode(instance, 'operated', WAIT)).rejects.toThrow(
      /the API runs this instance as self-hosted/,
    );
    await verifyInstanceMode(instance, 'self-hosted', WAIT);
    expect(await recorded('mode_stops_operated')).toEqual([{ mode: 'self-hosted' }]);
  });

  it('several API replicas starting at once record one row', async () => {
    const instance = config('mode_replicas');
    await Promise.all(Array.from({ length: 8 }, () => recordInstanceMode(instance, 'operated')));
    expect(await recorded('mode_replicas')).toEqual([{ mode: 'operated' }]);
    await verifyInstanceMode(instance, 'operated', WAIT);

    // A restart in the same mode leaves the row as it is.
    const pool = new Pool({ connectionString: instance.url, max: 1 });
    const before = await pool.query('select recorded_at from instance_mode');
    expect(await recordInstanceMode(instance, 'operated')).toBe('operated');
    const after = await pool.query('select recorded_at from instance_mode');
    await closePool(pool);
    expect(after.rows).toEqual(before.rows);
  });

  it('the worker started before the API on a fresh database waits for it, then obeys', async () => {
    const instance = config('mode_worker_first');
    const untold = verifyInstanceMode(instance, 'self-hosted', LONG_WAIT);
    const told = verifyInstanceMode(instance, 'operated', LONG_WAIT);
    // Neither has decided anything while nothing is recorded.
    const pending = Symbol('pending');
    const soon = new Promise((resolve) => setTimeout(() => resolve(pending), 150));
    expect(await Promise.race([untold.catch((error: unknown) => error), told, soon])).toBe(pending);

    await recordInstanceMode(instance, 'operated');
    await told;
    await expect(untold).rejects.toThrow(/set INSTANCE_MODE=operated on the worker/);
  });

  it('nothing recorded on a database an earlier release used: the worker gives up, in either mode', async () => {
    // An operated API of a release before #401 recorded nothing: the table is there, empty.
    const instance = config('mode_earlier_release');
    await expect(verifyInstanceMode(instance, 'self-hosted', WAIT)).rejects.toThrow(
      /not recorded yet: the API records it when it starts/,
    );
    await expect(verifyInstanceMode(instance, 'operated', WAIT)).rejects.toThrow(
      InstanceModeMismatchError,
    );
  });

  it('holds a single row, of a known mode', async () => {
    const pool = new Pool({ connectionString: config('mode_row').url, max: 1 });
    await expect(
      pool.query(`insert into instance_mode (singleton, mode) values (false, 'operated')`),
    ).rejects.toThrow(/instance_mode_singleton/);
    await expect(pool.query(`insert into instance_mode (mode) values ('cloud')`)).rejects.toThrow(
      /instance_mode_known/,
    );
    await closePool(pool);
  });
});
