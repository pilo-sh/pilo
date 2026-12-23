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
  const hash = async () =>
    (await pool.query(`select password_hash from admins where id = 'adm_a'`)).rows[0]
      .password_hash as string;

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

  it('never writes back an old password hash, from a sign-in nor a role change (#497)', async () => {
    // A sign-in and a role change read the admin before the password changes.
    const signingIn = await admins.findById('adm_a');
    const changing = await admins.findById('adm_a');
    const rotated = await admins.findById('adm_a');
    rotated?.changePassword('new-hash', now);
    await admins.savePassword(rotated!);

    signingIn?.recordSignIn(now);
    await expect(admins.recordSignIn(signingIn!, 'h')).resolves.toBe(false);
    await roster.locked(async (locked) => {
      changing?.changeRole('admin', now);
      await locked.saveRole(changing!);
    });
    expect(await hash()).toBe('new-hash');
    // Positive control: the sign-in checked against the current hash is recorded.
    await expect(admins.recordSignIn(signingIn!, 'new-hash')).resolves.toBe(true);
    expect(await hash()).toBe('new-hash');
  });

  it('refuses a second admin with the same email', async () => {
    await expect(admins.insert(owner('adm_a'))).resolves.toBe(false);
    expect((await admins.list()).map((admin) => admin.id)).toEqual(['adm_a', 'adm_b']);
  });

  // ADR-022 § 4: the email of someone the cloud operator manages identifies nobody.
  it('keeps an email to the admin who signs in with it, whoever else carries it (#377)', async () => {
    // Created before the admin's own row, so that an unfiltered read would return it first.
    await pool.query(
      `insert into admins (id, email, name, role, password_hash, external_id, created_at, updated_at)
       values ('adm_0', 'adm_a@example.test', 'Developer', 'read-only', null, 'user-1', $1, $1),
              ('adm_1', 'adm_a@example.test', 'Other', 'read-only', null, 'user-2', $1, $1)`,
      [new Date('2026-01-01T00:00:00.000Z')],
    );
    expect((await admins.findByEmail('adm_a@example.test'))?.id).toBe('adm_a');
    // Among admins with a password, the email stays one person's.
    await expect(admins.insert(owner('adm_a'))).resolves.toBe(false);
    await expect(
      pool.query(
        `insert into admins (id, email, name, role, password_hash, created_at, updated_at)
         values ('adm_c', 'adm_a@example.test', 'Twin', 'owner', 'h', now(), now())`,
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });
});
