import { createHash } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_APPLICATION_ID } from './database.constants.js';
import { runMigrations } from './migrations.js';

// The functions reserved for the cloud operator (#325), on a database of their own, owned as in
// production by a role that is neither superuser nor BYPASSRLS.
describe('cloud functions', () => {
  const NAME = 'cloud_functions';
  const OWNER_ROLE = 'pilo_cloud_functions_owner_test';
  const CLOUD_ROLE = 'pilo_cloud_functions_gateway_test';
  const FUNCTIONS = [
    'create_application(text, text)',
    'create_admin(text, text, text, text, text)',
    'set_admin_role(text, text, text)',
    'remove_admin(text, text)',
    'open_session(text)',
    'list_applications(text)',
  ];
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  let database: Pool;

  beforeAll(async () => {
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.query(`create database ${NAME}`);
    const url = new URL(testDatabaseUrl());
    url.pathname = `/${NAME}`;
    await runMigrations({ url: url.toString(), poolMax: 1 });
    database = new Pool({ connectionString: url.toString(), max: 1 });
    database.on('error', (error: Error & { code?: string }) => {
      if (error.code !== '57P01') {
        throw error;
      }
    });
    await database.query(`
      do $$ begin
        if not exists (select from pg_roles where rolname = '${OWNER_ROLE}') then
          create role ${OWNER_ROLE} nologin nosuperuser nobypassrls;
        end if;
        if not exists (select from pg_roles where rolname = '${CLOUD_ROLE}') then
          create role ${CLOUD_ROLE} nologin nosuperuser nobypassrls;
        end if;
      end $$;
      grant usage on schema public to ${OWNER_ROLE};
      grant select, insert, update, delete on all tables in schema public to ${OWNER_ROLE};
      grant execute on function current_application_id() to ${OWNER_ROLE};
      alter schema cloud owner to ${OWNER_ROLE};
      alter function cloud.new_id(text) owner to ${OWNER_ROLE};
      alter function cloud.record(text, integer, text, jsonb) owner to ${OWNER_ROLE};
      alter function cloud.check_admin(text, text) owner to ${OWNER_ROLE};
      ${FUNCTIONS.map((signature) => `alter function cloud.${signature} owner to ${OWNER_ROLE};`).join('\n')}
      -- What the operator's infrastructure does on a cloud instance.
      grant usage on schema cloud to ${CLOUD_ROLE};
      ${FUNCTIONS.map((signature) => `grant execute on function cloud.${signature} to ${CLOUD_ROLE};`).join('\n')}
    `);
  });

  afterAll(async () => {
    await database.end();
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.end();
  });

  // Runs statements as the role, in one transaction committed unless asked otherwise.
  async function as<T>(
    role: string,
    work: (client: PoolClient) => Promise<T>,
    { commit = true } = {},
  ): Promise<T> {
    const client = await database.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${role}`);
      const result = await work(client);
      await client.query(commit ? 'commit' : 'rollback');
      return result;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }
  const cloud = <T>(work: (client: PoolClient) => Promise<T>) => as(CLOUD_ROLE, work);
  const call = (text: string, values: unknown[] = []) =>
    cloud(async (client) => (await client.query(text, values)).rows[0] as Record<string, string>);
  const createApplication = async (slug: string) =>
    (await call('select cloud.create_application($1, $2) as id', [slug, `App ${slug}`])).id!;
  const createAdmin = async (application: string, person: string, role = 'owner') =>
    (
      await call('select cloud.create_admin($1, $2, $3, $4, $5) as id', [
        application,
        person,
        `${person}@Example.test`,
        ` ${person} `,
        role,
      ])
    ).id!;
  const memberships = async (person: string) =>
    (
      await database.query(
        `select m.application_id, m.role from admin_memberships m join admins a on a.id = m.admin_id
         where a.external_id = $1 order by m.application_id`,
        [person],
      )
    ).rows;

  // An application's roles, as stored.
  const roles = async (application: string) =>
    (
      await database.query(
        `select id, key, name, scope, permissions from roles where application_id = $1 order by id`,
        [application],
      )
    ).rows;

  it('creates an application with its own copy of the built-in roles', async () => {
    const id = await createApplication('acme');
    expect(id).toMatch(/^app_[0-9a-hjkmnp-tv-z]{26}$/);
    expect(await roles(id)).toEqual(await roles(DEFAULT_APPLICATION_ID));
    expect(await roles(id)).toHaveLength(5);
    await expect(createApplication('acme')).rejects.toMatchObject({ code: '23505' });
    await expect(createApplication('Not A Slug')).rejects.toMatchObject({ code: '22023' });
    // The console's own words: its pages would be hidden behind the application.
    for (const reserved of ['settings', 'sign-in', 'products']) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(createApplication(reserved)).rejects.toMatchObject({ code: '22023' });
    }
  });

  it('makes a person an admin of several applications, without a password', async () => {
    const first = await createApplication('first');
    const second = await createApplication('second');
    const id = await createAdmin(first, 'user-1');
    expect(await createAdmin(second, 'user-1', 'read-only')).toBe(id);
    const [person] = (
      await database.query('select email, name, role, password_hash from admins where id = $1', [
        id,
      ])
    ).rows;
    // Not an admin of the default application: the column read before #326 stays read only.
    expect(person).toEqual({
      email: 'user-1@example.test',
      name: 'user-1',
      role: 'read-only',
      password_hash: null,
    });
    expect(await memberships('user-1')).toEqual(
      [
        { application_id: first, role: 'owner' },
        { application_id: second, role: 'read-only' },
      ].toSorted((a, b) => a.application_id.localeCompare(b.application_id)),
    );
    await expect(createAdmin(second, 'user-1')).rejects.toMatchObject({ code: '23505' });
    await expect(createAdmin('app_90000000000000000000000000', 'user-1')).rejects.toMatchObject({
      code: 'P0002',
    });
    await expect(createAdmin(first, 'bad id!')).rejects.toMatchObject({ code: '22023' });
    await expect(createAdmin(first, 'user-2', 'superuser')).rejects.toMatchObject({
      code: '22023',
    });
  });

  // ADR-022 § 4: a developer who is also an admin of the instance, with the same email, stays
  // two people; the email of someone the operator manages collides with nobody's.
  it('makes a person an admin whoever else carries their email (#377)', async () => {
    const application = await createApplication('shared-email');
    await database.query(
      `insert into admins (id, email, name, role, password_hash, created_at, updated_at)
       values ('adm_operator', 'user-7@example.test', 'Operator', 'owner', 'h', now(), now())`,
    );
    const developer = await createAdmin(application, 'user-7');
    expect(developer).not.toBe('adm_operator');
    const twin = (
      await call('select cloud.create_admin($1, $2, $3, $4, $5) as id', [
        application,
        'user-8',
        'user-7@example.test',
        'Twin',
        'admin',
      ])
    ).id;
    const { rows } = await database.query(
      `select id, external_id, password_hash is not null as password from admins
       where email = 'user-7@example.test' order by external_id nulls first`,
    );
    expect(rows).toEqual([
      { id: 'adm_operator', external_id: null, password: true },
      { id: developer, external_id: 'user-7', password: false },
      { id: twin, external_id: 'user-8', password: false },
    ]);
  });

  it("changes and removes an admin, keeping each application's owner", async () => {
    const application = await createApplication('team');
    const other = await createApplication('elsewhere');
    await createAdmin(application, 'lead');
    await createAdmin(other, 'lead');
    await createAdmin(application, 'mate', 'admin');
    await expect(
      call('select cloud.set_admin_role($1, $2, $3)', [application, 'lead', 'admin']),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      call('select cloud.remove_admin($1, $2)', [application, 'lead']),
    ).rejects.toMatchObject({ code: '23514' });
    await call('select cloud.set_admin_role($1, $2, $3)', [application, 'mate', 'owner']);
    await call('select cloud.set_admin_role($1, $2, $3)', [application, 'lead', 'read-only']);
    expect(await memberships('mate')).toEqual([{ application_id: application, role: 'owner' }]);
    // Out of one application, still an admin of the other.
    await call('select cloud.remove_admin($1, $2)', [application, 'lead']);
    expect(await memberships('lead')).toEqual([{ application_id: other, role: 'owner' }]);
    // Out of every application: the person is removed, with their sessions.
    await database.query(
      `insert into admin_sessions (id, admin_id, token_hash, created_at, last_seen_at, expires_at)
       select 'ads_mate', id, 'hash-mate', now(), now(), now() + interval '1 day' from admins where external_id = 'mate'`,
    );
    await createAdmin(application, 'heir');
    await call('select cloud.remove_admin($1, $2)', [application, 'mate']);
    expect((await database.query(`select id from admins where external_id = 'mate'`)).rows).toEqual(
      [],
    );
    expect(
      (await database.query(`select id from admin_sessions where id = 'ads_mate'`)).rows,
    ).toEqual([]);
    await expect(
      call('select cloud.remove_admin($1, $2)', [application, 'mate']),
    ).rejects.toMatchObject({ code: 'P0002' });
  });

  it('opens a one-time sign-in token for a person who administers an application', async () => {
    const application = await createApplication('signin');
    const id = await createAdmin(application, 'signer');
    const { token } = await call('select cloud.open_session($1) as token', ['signer']);
    // 256 bits in base64url, stored as its SHA-256 digest only, for a minute.
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const { rows } = await database.query(
      `select admin_id, expires_at - created_at as lifetime from admin_sign_in_tokens where token_hash = $1`,
      [createHash('sha256').update(token!).digest('hex')],
    );
    expect(rows).toEqual([{ admin_id: id, lifetime: { minutes: 1 } }]);
    expect((await call('select cloud.open_session($1) as token', ['signer'])).token).not.toBe(
      token,
    );
    await expect(
      call('select cloud.open_session($1) as token', ['nobody-here']),
    ).rejects.toMatchObject({ code: 'P0002' });
  });

  it("lists a person's applications with their role in each, and nobody else's (#370)", async () => {
    const alpha = await createApplication('listed-alpha');
    const beta = await createApplication('listed-beta');
    await createAdmin(alpha, 'lister');
    await createAdmin(beta, 'lister', 'read-only');
    await createAdmin(beta, 'other-lister');
    const listed = await cloud(
      async (client) =>
        (await client.query('select id, slug, role from cloud.list_applications($1)', ['lister']))
          .rows,
    );
    expect(listed).toEqual([
      { id: alpha, slug: 'listed-alpha', role: 'owner' },
      { id: beta, slug: 'listed-beta', role: 'read-only' },
    ]);
    expect(
      await cloud(
        async (client) =>
          (await client.query('select id from cloud.list_applications($1)', ['nobody-known'])).rows,
      ),
    ).toEqual([]);
  });

  it("leaves the caller's application setting as it found it", async () => {
    const setting = await cloud(async (client) => {
      await client.query(`select set_config('app.application_id', 'app_x', true)`);
      await client.query(`select cloud.create_application('kept', 'Kept')`);
      return (await client.query(`select current_setting('app.application_id', true) as value`))
        .rows[0].value;
    });
    expect(setting).toBe('app_x');
  });

  it('records each call in the security audit log, under the calling role', async () => {
    const application = await createApplication('audited');
    await createAdmin(application, 'audited-person');
    const { rows } = await database.query(
      `select action, status, credential, subject, actor, details from security_audit_events
       where event = 'cloud.operation' and details->>'applicationId' = $1 order by occurred_at, action`,
      [application],
    );
    expect(rows).toEqual([
      expect.objectContaining({ action: 'create_application', status: 201, credential: 'cloud' }),
      expect.objectContaining({
        action: 'create_admin',
        status: 201,
        credential: 'cloud',
        subject: 'audited-person',
        details: expect.objectContaining({ role: 'owner' }),
      }),
    ]);
    // session_user: the test connects as the container's user, then takes the role.
    expect(rows.every((row) => typeof row.actor === 'string')).toBe(true);
  });

  it('is run by no one but the granted role, which reaches no table itself', async () => {
    for (const role of [OWNER_ROLE, 'public']) {
      const asRole = role === 'public' ? 'pilo_cloud_functions_nobody_test' : role;
      if (role === 'public') {
        // oxlint-disable-next-line no-await-in-loop
        await database.query(`
          do $$ begin
            if not exists (select from pg_roles where rolname = '${asRole}') then
              create role ${asRole} nologin nosuperuser nobypassrls;
            end if;
          end $$;
          grant usage on schema cloud to ${asRole};`);
      }
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        as(asRole, (client) => client.query(`select cloud.create_application('denied', 'Denied')`)),
      ).rejects.toMatchObject({ code: '42501' });
    }
    await expect(cloud((client) => client.query('select id from admins'))).rejects.toMatchObject({
      code: '42501',
    });
    await expect(
      cloud((client) => client.query(`select cloud.new_id('app')`)),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
