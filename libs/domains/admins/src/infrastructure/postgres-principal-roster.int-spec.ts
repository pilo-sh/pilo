import {
  createDatabaseConnection,
  DEFAULT_APPLICATION_ID,
  purgeApplicationRows,
} from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { CreateApplication } from '../application/create-application.js';
import { DeleteApplication } from '../application/delete-application.js';
import { RemovePrincipal } from '../application/remove-principal.js';
import { SetPrincipalRole } from '../application/set-principal-role.js';
import { ApplicationNotFoundError, ApplicationSlugTakenError } from '../domain/errors.js';
import type { ApplicationDataPurger, ApplicationRoleSeeder } from './admins.types.js';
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
  // The rows of every domain are the database library's to find; the job queue is not part of
  // this test (apps/api operator-api.int-spec covers both through the real bridge).
  const purged: ApplicationDataPurger = {
    purge: async (tx, applicationId) => ({
      rows: await purgeApplicationRows(tx, applicationId),
      jobs: 0,
    }),
  };
  const roster = new PostgresPrincipalRoster(db, seeded, purged);
  const deleteApplication = new DeleteApplication(roster);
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
      new PostgresPrincipalRoster(
        db,
        { seed: async () => Promise.reject(new Error('roles refused')) },
        purged,
      ),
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

  it('deletes an application with its rows, its memberships and the people left alone', async () => {
    const gone = await create.execute({ slug: 'gone', name: 'Gone', owner: person('user-gone') });
    const kept = await create.execute({ slug: 'kept', name: 'Kept', owner: person('user-kept') });
    const both = await setRole.execute({
      applicationId: gone.id,
      ...person('user-both'),
      role: 'admin',
    });
    await setRole.execute({ applicationId: kept.id, ...person('user-both'), role: 'read-only' });
    // An admin of the instance, who signs in with a password, also administers it.
    await pool.query(
      `insert into admins (id, email, name, role, password_hash, created_at, updated_at)
       values ('adm_password', 'password@example.test', 'Password', 'admin', 'hash', now(), now())`,
    );
    await pool.query(
      `insert into admin_memberships (application_id, admin_id, role, created_at)
       values ($1, 'adm_password', 'admin', now())`,
      [gone.id],
    );
    // Sessions and one-time sign-in tokens of the three people the operator manages.
    await pool.query(
      `insert into admin_sessions (id, admin_id, token_hash, created_at, last_seen_at, expires_at)
       select 'ses_' || id, id, 'session-' || id, now(), now(), now() + interval '1 hour' from admins`,
    );
    await pool.query(
      `insert into admin_sign_in_tokens (token_hash, admin_id, created_at, expires_at)
       select 'token-' || id, id, now(), now() + interval '1 minute' from admins`,
    );

    const deleted = await deleteApplication.execute(gone.id);
    expect(deleted).toEqual({
      id: gone.id,
      slug: 'gone',
      rows: { admin_memberships: 3, roles: 1 },
      jobs: 0,
      principals: 1,
    });
    expect(await count('applications', `id = '${gone.id}'`)).toBe(0);
    expect(await count('roles', `application_id = '${gone.id}'`)).toBe(0);
    expect(await count('admin_memberships', `application_id = '${gone.id}'`)).toBe(0);
    // Only the person who administered nothing else is gone, with their session and token.
    const left = await pool.query(`select id from admins order by id`);
    expect(left.rows.map((row) => row.id).toSorted()).toEqual(
      ['adm_password', both.adminId, kept.ownerId].toSorted(),
    );
    for (const table of ['admin_sessions', 'admin_sign_in_tokens']) {
      // oxlint-disable-next-line no-await-in-loop
      expect(await count(table, `admin_id = '${gone.ownerId}'`)).toBe(0);
      // oxlint-disable-next-line no-await-in-loop
      expect(await count(table)).toBe(3);
    }
    // The other application is as it was.
    expect(await count('roles', `application_id = '${kept.id}'`)).toBe(1);
    expect(await count('admin_memberships', `application_id = '${kept.id}'`)).toBe(2);
    // Its slug names an application again.
    await expect(
      create.execute({ slug: 'gone', name: 'Again', owner: person('user-gone') }),
    ).resolves.toMatchObject({ slug: 'gone' });
  });

  it('leaves an application whole when something of it cannot be removed', async () => {
    const failing = new DeleteApplication(
      new PostgresPrincipalRoster(db, seeded, {
        // Removes the rows, then fails: as a statement refused late in the transaction.
        purge: async (tx, applicationId) => {
          await purgeApplicationRows(tx, applicationId);
          throw new Error('jobs refused');
        },
      }),
    );
    const { id, ownerId } = await create.execute({
      slug: 'acme',
      name: 'Acme',
      owner: person('user-1'),
    });
    await expect(failing.execute(id)).rejects.toThrow('jobs refused');
    expect(await count('applications', `id = '${id}'`)).toBe(1);
    expect(await count('roles', `application_id = '${id}'`)).toBe(1);
    expect(await count('admin_memberships', `application_id = '${id}'`)).toBe(1);
    expect(await count('admins', `id = '${ownerId}'`)).toBe(1);
  });

  it('never interleaves a deletion with a role given in the same application', async () => {
    const { id } = await create.execute({ slug: 'acme', name: 'Acme', owner: person('user-a') });
    const [deleted, given] = await Promise.allSettled([
      deleteApplication.execute(id),
      setRole.execute({ applicationId: id, ...person('user-b'), role: 'admin' }),
    ]);
    expect(deleted.status).toBe('fulfilled');
    // Given before the deletion, and removed with the application, or refused after it.
    if (given.status === 'rejected') {
      expect(given.reason).toBeInstanceOf(ApplicationNotFoundError);
    }
    expect(await count('admin_memberships', `application_id = '${id}'`)).toBe(0);
    expect(await count('admins')).toBe(0);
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
