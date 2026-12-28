import { Pool } from 'pg';
import { closePool, testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InstanceIdentityMismatchError } from './database.errors.js';
import {
  recordInstanceIdentity,
  verifyInstanceIdentity,
  verifyInstanceIdentityBeforeMigration,
} from './instance-identity.js';
import { runMigrations } from './migrations.js';

const config = (name: string) => {
  const url = new URL(testDatabaseUrl());
  url.pathname = `/${name}`;
  return { url: url.toString(), poolMax: 1 };
};

// The instance's immutable identity (ADR-013 § 3), on databases of its own.
describe('instance identity', () => {
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  const databases = ['identity_fresh', 'identity_legacy'];
  const EMPTY = 'identity_empty';

  beforeAll(async () => {
    for (const name of databases) {
      // oxlint-disable-next-line no-await-in-loop
      await admin.query(`create database ${name}`);
      // oxlint-disable-next-line no-await-in-loop
      await runMigrations(config(name));
    }
  });

  afterAll(async () => {
    for (const name of [...databases, EMPTY]) {
      // oxlint-disable-next-line no-await-in-loop
      await admin.query(`drop database if exists ${name} with (force)`);
    }
    await admin.end();
  });

  it('is recorded by the first migration job, then immutable', async () => {
    const fresh = config('identity_fresh');
    await expect(verifyInstanceIdentity(fresh, 'ins_123')).rejects.toThrow(/not recorded yet/);

    await recordInstanceIdentity(fresh, 'ins_123');
    await recordInstanceIdentity(fresh, 'ins_123');
    await verifyInstanceIdentity(fresh, 'ins_123');

    // Another identifier, e.g. a backup restored under another instance, fails closed.
    await expect(recordInstanceIdentity(fresh, 'ins_456')).rejects.toThrow(
      InstanceIdentityMismatchError,
    );
    await expect(verifyInstanceIdentity(fresh, 'ins_456')).rejects.toThrow(
      /does not match this instance's recorded identity ins_123/,
    );
    // Removing it is refused too.
    await expect(recordInstanceIdentity(fresh, undefined)).rejects.toThrow(
      /INSTANCE_ID is missing/,
    );
    await expect(verifyInstanceIdentity(fresh, undefined)).rejects.toThrow(
      /INSTANCE_ID is missing/,
    );

    const pool = new Pool({ connectionString: fresh.url, max: 1 });
    const { rows } = await pool.query('select instance_id from instance_identity');
    await closePool(pool);
    expect(rows).toEqual([{ instance_id: 'ins_123' }]);
  });

  it('lets an instance without identity run until the operator sets one', async () => {
    const legacy = config('identity_legacy');
    await recordInstanceIdentity(legacy, undefined);
    await verifyInstanceIdentity(legacy, undefined);

    await recordInstanceIdentity(legacy, 'ins_789');
    await verifyInstanceIdentity(legacy, 'ins_789');
  });

  it('is checked before any migration is applied', async () => {
    // A database never migrated has no identity table: nothing to check yet.
    await admin.query(`create database ${EMPTY}`);
    await verifyInstanceIdentityBeforeMigration(config(EMPTY), 'ins_new');

    // A database migrated before identities existed has the table but no row.
    await runMigrations(config(EMPTY));
    await verifyInstanceIdentityBeforeMigration(config(EMPTY), 'ins_new');
    await verifyInstanceIdentityBeforeMigration(config(EMPTY), undefined);

    // An identified instance refuses another identifier, or none, before anything is applied.
    const fresh = config('identity_fresh');
    await recordInstanceIdentity(fresh, 'ins_123');
    await verifyInstanceIdentityBeforeMigration(fresh, 'ins_123');
    await expect(verifyInstanceIdentityBeforeMigration(fresh, 'ins_456')).rejects.toThrow(
      InstanceIdentityMismatchError,
    );
    await expect(verifyInstanceIdentityBeforeMigration(fresh, undefined)).rejects.toThrow(
      /INSTANCE_ID is missing/,
    );
  });

  it('holds a single row', async () => {
    const pool = new Pool({ connectionString: config('identity_legacy').url, max: 1 });
    await expect(
      pool.query(`insert into instance_identity (singleton, instance_id) values (false, 'x')`),
    ).rejects.toThrow(/instance_identity_singleton/);
    await closePool(pool);
  });
});
