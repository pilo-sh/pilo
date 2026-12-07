import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ChangeAdminRole } from '../application/change-admin-role.js';
import { RemoveAdmin } from '../application/remove-admin.js';
import { Admin } from '../domain/admin.js';
import { PostgresAdminRepository } from './postgres-admin.repository.js';
import { PostgresAdminRoster } from './postgres-admin-roster.js';

const now = new Date('2026-11-16T09:00:00.000Z');
const owner = (id: string) =>
  Admin.create({
    id,
    email: `${id}@example.test`,
    name: id,
    role: 'owner',
    passwordHash: 'h',
    now,
  });

describe('admin roster', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 4 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const admins = new PostgresAdminRepository(db);
  const roster = new PostgresAdminRoster(db);
  const owners = async () =>
    (await pool.query(`select count(*)::int as n from admins where role = 'owner'`)).rows[0]
      .n as number;

  beforeEach(async () => {
    await truncateAllTables(pool);
    await admins.insert(owner('adm_a'));
    await admins.insert(owner('adm_b'));
  });
  afterAll(() => pool.end());

  it('keeps an owner when two owners demote each other at once', async () => {
    const change = new ChangeAdminRole(roster, () => now);
    const results = await Promise.allSettled([
      change.execute({ id: 'adm_a', role: 'admin' }),
      change.execute({ id: 'adm_b', role: 'admin' }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await owners()).toBe(1);
  });

  it('keeps an owner when two owners remove each other at once', async () => {
    const remove = new RemoveAdmin(roster);
    const results = await Promise.allSettled([remove.execute('adm_a'), remove.execute('adm_b')]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await owners()).toBe(1);
  });

  it('refuses a second admin with the same email', async () => {
    await expect(admins.insert(owner('adm_a'))).resolves.toBe(false);
    expect((await admins.list()).map((admin) => admin.id)).toEqual(['adm_a', 'adm_b']);
  });
});
