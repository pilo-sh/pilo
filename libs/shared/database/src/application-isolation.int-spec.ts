import { Pool } from 'pg';
import { testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_APPLICATION_ID } from './database.constants.js';
import { runMigrations } from './migrations.js';

// A person signing up as Ada, under one id.
const signUp = (id: string) =>
  `insert into auth_users (id, email, email_verified, first_name, locale, access, created_at, updated_at) values ('${id}', 'ada@example.com', true, 'Ada', 'en', 'granted', now(), now())`;

// Row level security between applications (#324), on a database of its own.
describe('application isolation', () => {
  const NAME = 'application_isolation';
  // Like the API's database user in production: neither superuser nor BYPASSRLS (the test
  // container's user is a superuser, which always bypasses row level security).
  const APP_ROLE = 'pilo_application_isolation_test';
  const OTHER = 'app_50000000000000000000000000';
  // Tables whose rows open across applications, for reading only: a presented API key (#324),
  // a person's own admin memberships (#326).
  const ACROSS_APPLICATIONS = new Set(['admin_memberships', 'api_keys']);
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  let owner: Pool;

  beforeAll(async () => {
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.query(`create database ${NAME}`);
    const url = new URL(testDatabaseUrl());
    url.pathname = `/${NAME}`;
    await runMigrations({ url: url.toString(), poolMax: 1 });
    owner = new Pool({ connectionString: url.toString(), max: 1 });
    // Dropping the database with (force) at the end may still find a connection of this pool
    // closing: the server then terminates it (57P01), which is expected and nothing else is.
    owner.on('error', (error: Error & { code?: string }) => {
      if (error.code !== '57P01') {
        throw error;
      }
    });
    await owner.query(`
      do $$ begin
        if not exists (select from pg_roles where rolname = '${APP_ROLE}') then
          create role ${APP_ROLE} nologin nosuperuser nobypassrls;
        end if;
      end $$;
      grant usage on schema public to ${APP_ROLE};
      grant select, insert, update, delete on all tables in schema public to ${APP_ROLE};
      grant execute on function current_application_id() to ${APP_ROLE};
      insert into applications (id, slug, name) values ('${OTHER}', 'other', 'Other');
      insert into api_keys (id, application_id, name, prefix, hash, scopes, created_at) values
        ('key_default', '${DEFAULT_APPLICATION_ID}', 'Default', 'pk_d', 'hd', '{}', now()),
        ('key_other', '${OTHER}', 'Other', 'pk_o', 'ho', '{}', now());
      insert into organizations (id, application_id, kind, created_by, created_at, updated_at) values
        ('org_default', '${DEFAULT_APPLICATION_ID}', 'PERSONAL', 'acc_d', now(), now()),
        ('org_other', '${OTHER}', 'PERSONAL', 'acc_o', now(), now());
    `);
  });

  afterAll(async () => {
    await owner.end();
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.end();
  });

  // Runs statements as the application's role, in one transaction rolled back afterwards.
  async function asApplication<T>(
    applicationId: string | undefined,
    work: (query: (text: string) => Promise<{ rows: Record<string, unknown>[] }>) => Promise<T>,
  ): Promise<T> {
    const client = await owner.connect();
    try {
      await client.query('begin');
      await client.query(`set local role ${APP_ROLE}`);
      if (applicationId !== undefined) {
        await client.query(`select set_config('app.application_id', $1, true)`, [applicationId]);
      }
      return await work((text) => client.query(text));
    } finally {
      await client.query('rollback');
      client.release();
    }
  }

  const ids = async (applicationId: string | undefined, table: string, extra = '') =>
    asApplication(applicationId, async (query) => {
      if (extra) {
        await query(extra);
      }
      return (await query(`select id from ${table} order by id`)).rows.map((row) => row.id);
    });

  it('forces row level security on every application-owned table, narrowed to its application', async () => {
    const { rows } = await owner.query<{
      table: string;
      enabled: boolean;
      forced: boolean;
      policy: string | null;
      permissive: boolean | null;
      others: number;
    }>(`
      select c.relname as table, c.relrowsecurity as enabled, c.relforcerowsecurity as forced,
        p.polname as policy, p.polpermissive as permissive,
        (select count(*)::int from pg_policy o where o.polrelid = c.oid and o.oid <> p.oid) as others
      from information_schema.columns col
      join pg_class c on c.relname = col.table_name and c.relnamespace = 'public'::regnamespace
      left join pg_policy p on p.polrelid = c.oid and p.polname = c.relname || '_application'
        and pg_get_expr(p.polqual, p.polrelid) like '%current_application_id()%'
        and pg_get_expr(p.polwithcheck, p.polrelid) like '%current_application_id()%'
      where col.table_schema = 'public' and col.column_name = 'application_id'
      order by c.relname`);
    expect(rows.length).toBeGreaterThan(70);
    for (const row of rows) {
      expect(row, row.table).toMatchObject({ enabled: true, forced: true });
      expect(row.policy, row.table).toBe(`${row.table}_application`);
      // Next to other policies, it must narrow them (restrictive), never widen them. The
      // exceptions open one row of any application, for reading only (ACROSS_APPLICATIONS).
      expect(row.permissive, row.table).toBe(
        row.others === 0 || ACROSS_APPLICATIONS.has(row.table),
      );
    }
  });

  it('shows an application its own rows only, and nothing outside any application', async () => {
    // Fails closed (#324): no application set, no row, even of the default application.
    expect(await ids(undefined, 'api_keys')).toEqual([]);
    expect(
      await ids(undefined, 'organizations', `select set_config('app.cross_tenant', 'on', true)`),
    ).toEqual([]);
    await asApplication(undefined, async (query) => {
      await expect(
        query(
          `insert into api_keys (id, name, prefix, hash, scopes, created_at) values ('key_none', 'k', 'sk_', 'hn', '{}', now())`,
        ),
      ).rejects.toMatchObject({ code: '42501' });
    });
    expect(await ids(DEFAULT_APPLICATION_ID, 'api_keys')).toEqual(['key_default']);
    expect(await ids(OTHER, 'api_keys')).toEqual(['key_other']);
    expect(await ids('app_60000000000000000000000000', 'api_keys')).toEqual([]);
  });

  it('keeps an admin read across organizations inside its application', async () => {
    const crossTenant = `select set_config('app.cross_tenant', 'on', true)`;
    expect(await ids(DEFAULT_APPLICATION_ID, 'organizations', crossTenant)).toEqual([
      'org_default',
    ]);
    expect(await ids(OTHER, 'organizations', crossTenant)).toEqual(['org_other']);
    // An organization's own context does not reach it from another application either.
    expect(
      await ids(
        OTHER,
        'organizations',
        `select set_config('app.organization_id', 'org_default', true)`,
      ),
    ).toEqual([]);
  });

  it('gives each application its own single row of settings', async () => {
    const save = `insert into contact_settings (notification_recipients, updated_at) values ('{}', now())`;
    await asApplication(DEFAULT_APPLICATION_ID, async (query) => {
      await query(save);
      await query(`select set_config('app.application_id', '${OTHER}', true)`);
      await query(save);
      await expect(query(save)).rejects.toMatchObject({
        code: '23505',
        constraint: 'contact_settings_pk',
      });
    });
  });

  it('keys what an application names within it only', async () => {
    const topic = `insert into contact_topics (code, created_at) values ('sales', now())`;
    await asApplication(DEFAULT_APPLICATION_ID, async (query) => {
      await query(topic);
      await query(`select set_config('app.application_id', '${OTHER}', true)`);
      await query(topic);
      await expect(query(topic)).rejects.toMatchObject({
        code: '23505',
        constraint: 'contact_topics_pk',
      });
    });
  });

  it("gives each application its own roles, and refers only to its own application's", async () => {
    await asApplication(OTHER, async (query) => {
      await query(`select set_config('app.organization_id', 'org_other', true)`);
      // Its own copy of a built-in role, under the default application's id.
      await query(
        `insert into roles (id, key, name, scope, permissions, created_at, updated_at) values ('rol_builtin_member', 'member', 'Member', 'organization', '{}', now(), now())`,
      );
      await query(
        `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at) values ('mem_1', 'org_other', 'acc_o', 'rol_builtin_member', now(), now())`,
      );
      // The default application's admin role has no copy here: it cannot be referred to.
      await expect(
        query(
          `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at) values ('mem_2', 'org_other', 'acc_p', 'rol_builtin_admin', now(), now())`,
        ),
      ).rejects.toMatchObject({ code: '23503' });
    });
  });

  it('finds the API key presented, whatever its application, and that one only', async () => {
    await asApplication(DEFAULT_APPLICATION_ID, async (query) => {
      const visible = async () =>
        (await query('select id, application_id from api_keys order by id')).rows;
      expect(await visible()).toEqual([
        { id: 'key_default', application_id: DEFAULT_APPLICATION_ID },
      ]);
      // The hash of key_other's secret, presented: that key opens, of its own application.
      await query(`select set_config('app.token_hash', 'ho', true)`);
      expect(await visible()).toEqual([
        { id: 'key_default', application_id: DEFAULT_APPLICATION_ID },
        { id: 'key_other', application_id: OTHER },
      ]);
      // Read only: the presented key of another application is not changed from here.
      const { rows } = await query(
        `update api_keys set name = 'changed' where id = 'key_other' returning id`,
      );
      expect(rows).toEqual([]);
    });
  });

  // The admin memberships the default application reads with `adminId` as the current person.
  const memberships = (adminId: string) =>
    asApplication(DEFAULT_APPLICATION_ID, async (query) => {
      await query(`select set_config('app.admin_id', '${adminId}', true)`);
      return (
        await query('select application_id, admin_id, role from admin_memberships order by 1, 2')
      ).rows;
    });

  it("lists a person's own admin memberships across applications, and no one else's", async () => {
    await owner.query(`
      insert into admins (id, email, name, role, password_hash, created_at, updated_at) values
        ('adm_ada', 'ada@example.test', 'Ada', 'owner', 'x', now(), now()),
        ('adm_bob', 'bob@example.test', 'Bob', 'owner', 'x', now(), now());
      insert into admin_memberships (application_id, admin_id, role, created_at) values
        ('${DEFAULT_APPLICATION_ID}', 'adm_ada', 'owner', now()),
        ('${OTHER}', 'adm_ada', 'read-only', now()),
        ('${OTHER}', 'adm_bob', 'owner', now());
    `);
    expect(await memberships('adm_ada')).toEqual([
      { application_id: DEFAULT_APPLICATION_ID, admin_id: 'adm_ada', role: 'owner' },
      { application_id: OTHER, admin_id: 'adm_ada', role: 'read-only' },
    ]);
    // Bob's membership of the other application stays his: Ada's id does not open it.
    expect(await memberships('adm_bob')).toEqual([
      { application_id: DEFAULT_APPLICATION_ID, admin_id: 'adm_ada', role: 'owner' },
      { application_id: OTHER, admin_id: 'adm_bob', role: 'owner' },
    ]);
  });

  it('keeps what an application chooses unique within it only', async () => {
    await asApplication(DEFAULT_APPLICATION_ID, async (query) => {
      await query(signUp('usr_1'));
      // The same address in another application: another person.
      await query(`select set_config('app.application_id', '${OTHER}', true)`);
      await query(signUp('usr_2'));
      // Twice in one application: refused, under the constraint the code recognizes.
      await expect(query(signUp('usr_3'))).rejects.toMatchObject({
        code: '23505',
        constraint: 'auth_users_email_unique',
      });
    });
  });

  it('refuses to write a row into another application, and writes new rows into the current one', async () => {
    await asApplication(OTHER, async (query) => {
      await expect(
        query(
          `insert into api_keys (id, application_id, name, prefix, hash, scopes, created_at) values ('key_x', '${DEFAULT_APPLICATION_ID}', 'X', 'pk_x', 'hx', '{}', now())`,
        ),
      ).rejects.toMatchObject({ code: '42501' });
    });
    await asApplication(OTHER, async (query) => {
      await expect(
        query(
          `update api_keys set application_id = '${DEFAULT_APPLICATION_ID}' where id = 'key_other'`,
        ),
      ).rejects.toMatchObject({ code: '42501' });
    });
    await asApplication(OTHER, async (query) => {
      await query(
        `insert into api_keys (id, name, prefix, hash, scopes, created_at) values ('key_y', 'Y', 'pk_y', 'hy', '{}', now())`,
      );
      const { rows } = await query(`select application_id from api_keys where id = 'key_y'`);
      expect(rows).toEqual([{ application_id: OTHER }]);
    });
    // Another application's row cannot be changed or deleted from here: it is not even seen.
    await asApplication(OTHER, async (query) => {
      const updated = await query(`update api_keys set name = 'Taken' where id = 'key_default'`);
      const deleted = await query(`delete from api_keys where id = 'key_default'`);
      expect(
        [updated, deleted].map((result) => (result as { rowCount?: number }).rowCount),
      ).toEqual([0, 0]);
    });
  });
});
