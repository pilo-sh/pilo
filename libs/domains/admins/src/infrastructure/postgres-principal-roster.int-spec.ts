import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { CreateApplication } from '../application/create-application.js';
import { RemovePrincipal } from '../application/remove-principal.js';
import { SetPrincipalRole } from '../application/set-principal-role.js';
import { ApplicationSlugTakenError } from '../domain/errors.js';
import type { ApplicationRoleSeeder } from './admins.types.js';
import { PostgresPrincipalRoster } from './postgres-principal-roster.js';

const now = new Date('2026-12-09T10:00:00.000Z');
const person = (externalId: string) => ({
  externalId,
  email: `${externalId}@example.test`,
  name: externalId,
});

// The operator's roster on PostgreSQL (ADR-022 § 5). The roles of a new application belong to the
// organizations domain: a stand-in writes one here, and the real ones are checked through the API
// (apps/api operator-api.int-spec), on a database where row level security applies.
describe('principal roster', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 4 });
  const seeded: ApplicationRoleSeeder = {
    seed: async (tx, applicationId, at) => {
      await tx.execute(
        `insert into roles (application_id, id, key, name, scope, permissions, created_at, updated_at)
         values ('${applicationId}', 'rol_test', null, 'Test', 'organization', '{}', '${at.toISOString()}', '${at.toISOString()}')`,
      );
    },
  };
  const roster = new PostgresPrincipalRoster(db, seeded);
  const create = new CreateApplication(roster, () => now);
  const setRole = new SetPrincipalRole(roster, () => now);
  const remove = new RemovePrincipal(roster);
  const count = async (table: string, where = 'true') =>
    (await pool.query(`select count(*)::int as n from ${table} where ${where}`)).rows[0]
      .n as number;

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('stores an application with its roles and its owner, at the time it was created', async () => {
    const created = await create.execute({ slug: 'acme', name: 'Acme', owner: person('user-1') });
    const { rows } = await pool.query(
      `select app.slug, app.name, app.created_at, r.id as role, a.external_id, a.password_hash, m.role as owner
       from applications app
       join roles r on r.application_id = app.id
       join admin_memberships m on m.application_id = app.id
       join admins a on a.id = m.admin_id
       where app.id = $1`,
      [created.id],
    );
    expect(rows).toEqual([
      {
        slug: 'acme',
        name: 'Acme',
        created_at: now,
        role: 'rol_test',
        external_id: 'user-1',
        password_hash: null,
        owner: 'owner',
      },
    ]);
    await expect(
      create.execute({ slug: 'acme', name: 'Again', owner: person('user-2') }),
    ).rejects.toThrow(ApplicationSlugTakenError);
    expect(await count('admins')).toBe(1);
  });

  it('leaves no application when its roles cannot be stored', async () => {
    const failing = new CreateApplication(
      new PostgresPrincipalRoster(db, {
        seed: async () => Promise.reject(new Error('roles refused')),
      }),
    );
    await expect(
      failing.execute({ slug: 'acme', name: 'Acme', owner: person('user-1') }),
    ).rejects.toThrow('roles refused');
    expect(await count('applications', `id <> '${DEFAULT_APPLICATION_ID}'`)).toBe(0);
    expect(await count('admins')).toBe(0);
  });

  it('leaves no application when its owner cannot be stored', async () => {
    // The database refuses an email that is not lower case, which the domain never sends.
    await expect(
      roster.locked(async (locked) => {
        await locked.createApplication({
          id: 'app_atomic',
          slug: 'atomic',
          name: 'A',
          createdAt: now,
        });
        await locked.addPrincipal(
          'adm_atomic',
          { ...person('user-1'), email: 'UPPER@example.test' },
          now,
        );
      }),
    ).rejects.toThrow();
    expect(await count('applications', `id = 'app_atomic'`)).toBe(0);
    expect(await count('roles', `application_id = 'app_atomic'`)).toBe(0);
    expect(await count('admins')).toBe(0);
  });

  it('keeps an owner when two owners are demoted or removed at once', async () => {
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: person('user-a') });
    await setRole.execute({ applicationId: id, ...person('user-b'), role: 'owner' });
    const demoted = await Promise.allSettled([
      setRole.execute({ applicationId: id, ...person('user-a'), role: 'admin' }),
      setRole.execute({ applicationId: id, ...person('user-b'), role: 'admin' }),
    ]);
    expect(demoted.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const removed = await Promise.allSettled([
      remove.execute({ applicationId: id, externalId: 'user-a' }),
      remove.execute({ applicationId: id, externalId: 'user-b' }),
    ]);
    expect(removed.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await count('admin_memberships', `application_id = '${id}' and role = 'owner'`)).toBe(1);
    expect(await count('admin_memberships', `application_id = '${id}'`)).toBe(1);
  });

  it('leaves the connection it used in the application it had', async () => {
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: person('user-1') });
    await setRole.execute({ applicationId: id, ...person('user-2'), role: 'admin' });
    // The settings are the transaction's: every connection of the pool is back as it was.
    const settings = await Promise.all(
      Array.from({ length: 8 }, async () =>
        pool.query(
          `select current_setting('app.application_id', true) as application, current_setting('app.admin_id', true) as admin`,
        ),
      ),
    );
    for (const { rows } of settings) {
      expect(rows[0].application ?? '').not.toBe(id);
      expect(rows[0].admin ?? '').toBe('');
    }
  });
});
