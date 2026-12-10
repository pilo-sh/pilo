import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { closePool, testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_APPLICATION_ID, MIGRATIONS_FOLDER } from './database.constants.js';

const MIGRATION = '0080';

function statementsOf(file: string): string[] {
  return readFileSync(join(MIGRATIONS_FOLDER, file), 'utf8')
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

// The migrations before the one under test, and that one, each as its statements.
function migrations(): { before: string[]; under: string[] } {
  const files = readdirSync(MIGRATIONS_FOLDER)
    .filter((name) => name.endsWith('.sql'))
    .toSorted();
  return {
    before: files.filter((name) => name.slice(0, 4) < MIGRATION).flatMap(statementsOf),
    under: files.filter((name) => name.startsWith(MIGRATION)).flatMap(statementsOf),
  };
}

// Upgrade test (docs/TESTING.md): a database of the previous release, holding pins, takes
// migration 0080 (#408) as its owner, who is neither superuser nor BYPASSRLS, like production's.
describe('migration 0080 (project pins follow their project)', () => {
  const NAME = 'project_pins_upgrade_test';
  const OWNER = 'project_pins_upgrade_owner';
  const OTHER = 'app_80000000000000000000000000';
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  let superuser: Pool;
  let owner: Pool;

  const pins = async () =>
    (
      await superuser.query(
        'select application_id, account_id, project_id from project_pins order by account_id, project_id',
      )
    ).rows;

  beforeAll(async () => {
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.query(`drop role if exists ${OWNER}`);
    await admin.query(`create role ${OWNER} login nosuperuser nobypassrls password 'pins-owner'`);
    await admin.query(`create database ${NAME} owner ${OWNER}`);
    const url = new URL(testDatabaseUrl());
    url.pathname = `/${NAME}`;
    superuser = new Pool({ connectionString: url.toString(), max: 1 });
    url.username = OWNER;
    url.password = 'pins-owner';
    owner = new Pool({ connectionString: url.toString(), max: 1 });
    for (const statement of migrations().before) {
      // oxlint-disable-next-line no-await-in-loop
      await owner.query(statement);
    }
    // Written by the superuser, whom no policy concerns: two applications, an account in each,
    // and an account deleted since, whose pins stayed.
    await superuser.query(`
      insert into applications (id, slug, name) values ('${OTHER}', 'other', 'Other');
      insert into auth_users (id, application_id, email, email_verified, first_name, locale, access, created_at, updated_at) values
        ('usr_ada', '${DEFAULT_APPLICATION_ID}', 'ada@example.com', true, 'Ada', 'en', 'granted', now(), now()),
        ('usr_bob', '${OTHER}', 'bob@example.com', true, 'Bob', 'en', 'granted', now(), now());
      insert into projects (id, application_id, organization_id, name, visibility, metadata, created_by, created_at, updated_at) values
        ('prj_app', '${DEFAULT_APPLICATION_ID}', 'org_a', 'App', 'organization', '{}', 'usr_ada', now(), now()),
        ('prj_site', '${DEFAULT_APPLICATION_ID}', 'org_a', 'Site', 'organization', '{}', 'usr_ada', now(), now()),
        ('prj_other', '${OTHER}', 'org_b', 'Other', 'organization', '{}', 'usr_bob', now(), now());
      insert into project_pins (application_id, account_id, project_id, created_at) values
        ('${DEFAULT_APPLICATION_ID}', 'usr_ada', 'prj_app', now()),
        ('${DEFAULT_APPLICATION_ID}', 'usr_ada', 'prj_site', now()),
        ('${DEFAULT_APPLICATION_ID}', 'usr_deleted', 'prj_app', now()),
        ('${OTHER}', 'usr_bob', 'prj_other', now()),
        ('${OTHER}', 'usr_gone', 'prj_other', now());
    `);
    for (const statement of migrations().under) {
      // oxlint-disable-next-line no-await-in-loop
      await owner.query(statement);
    }
  });

  afterAll(async () => {
    await Promise.all([superuser, owner].filter(Boolean).map((pool) => closePool(pool)));
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.query(`drop role if exists ${OWNER}`);
    await admin.end();
  });

  it('removes the pins of accounts that no longer exist, and no other', async () => {
    expect(await pins()).toEqual([
      { application_id: DEFAULT_APPLICATION_ID, account_id: 'usr_ada', project_id: 'prj_app' },
      { application_id: DEFAULT_APPLICATION_ID, account_id: 'usr_ada', project_id: 'prj_site' },
      { application_id: OTHER, account_id: 'usr_bob', project_id: 'prj_other' },
    ]);
  });

  it('leaves row level security forced on the tables it read whole', async () => {
    const { rows } = await superuser.query(
      `select relname, relrowsecurity, relforcerowsecurity from pg_class
       where relname in ('auth_users', 'project_pins') order by relname`,
    );
    expect(rows).toEqual([
      { relname: 'auth_users', relrowsecurity: true, relforcerowsecurity: true },
      { relname: 'project_pins', relrowsecurity: true, relforcerowsecurity: true },
    ]);
    // The owner itself sees no row again.
    for (const table of ['auth_users', 'project_pins']) {
      // oxlint-disable-next-line no-await-in-loop
      const seen = await owner.query(`select count(*)::int as n from ${table}`);
      expect([table, seen.rows]).toEqual([table, [{ n: 0 }]]);
    }
  });

  it('keeps the foreign key valid for the rows that stay, and deletes a pin with its project', async () => {
    const { rows } = await superuser.query(
      `select confdeltype, convalidated from pg_constraint where conname = 'project_pins_project_fk'`,
    );
    expect(rows).toEqual([{ confdeltype: 'c', convalidated: true }]);
    await expect(
      superuser.query(
        `insert into project_pins (application_id, account_id, project_id, created_at)
         values ('${DEFAULT_APPLICATION_ID}', 'usr_ada', 'prj_missing', now())`,
      ),
    ).rejects.toThrow(/project_pins_project_fk/);

    await superuser.query(`delete from projects where id = 'prj_app'`);
    expect(await pins()).toEqual([
      { application_id: DEFAULT_APPLICATION_ID, account_id: 'usr_ada', project_id: 'prj_site' },
      { application_id: OTHER, account_id: 'usr_bob', project_id: 'prj_other' },
    ]);
  });
});
