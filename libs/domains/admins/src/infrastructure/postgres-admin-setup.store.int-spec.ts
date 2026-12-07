import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Admin } from '../domain/admin.js';
import { PostgresAdminSetupStore } from './postgres-admin-setup.store.js';

const now = new Date('2026-11-16T09:00:00.000Z');
const owner = (id: string) =>
  Admin.create({
    id,
    email: `${id}@example.test`,
    name: id,
    role: 'owner',
    passwordHash: 'scrypt$x',
    now,
  });

describe('first run setup store', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 4 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const setup = new PostgresAdminSetupStore(db);
  const count = async (table: string) =>
    (await pool.query(`select count(*)::int as n from ${table}`)).rows[0].n as number;

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('creates one owner whatever the concurrency, then issues no token', async () => {
    await expect(setup.issueToken('token-a', now)).resolves.toBe(true);
    await expect(setup.issueToken('token-b', now)).resolves.toBe(true);
    const results = await Promise.all([
      setup.createOwner('token-a', owner('adm_a')),
      setup.createOwner('token-b', owner('adm_b')),
      setup.createOwner('token-a', owner('adm_c')),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await count('admins')).toBe(1);
    expect(await count('admin_setup_tokens')).toBe(0);
    await expect(setup.issueToken('token-c', now)).resolves.toBe(false);
    expect(await count('admin_setup_tokens')).toBe(0);
  });

  it('records a token issued by several replicas once (#318)', async () => {
    await expect(setup.issueToken('configured', now)).resolves.toBe(true);
    await expect(setup.issueToken('configured', now)).resolves.toBe(true);
    expect(await count('admin_setup_tokens')).toBe(1);
    await expect(setup.createOwner('configured', owner('adm_a'))).resolves.toBe(true);
  });

  it('creates nothing with a token it never issued', async () => {
    await setup.issueToken('token-a', now);
    await expect(setup.createOwner('forged', owner('adm_a'))).resolves.toBe(false);
    expect(await count('admins')).toBe(0);
    expect(await count('admin_setup_tokens')).toBe(1);
  });
});
