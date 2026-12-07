import { Pool } from 'pg';
import { testDatabaseUrl } from '@pilo/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_APPLICATION_ID, DEFAULT_APPLICATION_SLUG } from './database.constants.js';
import { runMigrations } from './migrations.js';

// The applications an instance serves (#324), on a database of their own.
describe('applications', () => {
  const NAME = 'applications_fresh';
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  let pool: Pool;

  beforeAll(async () => {
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.query(`create database ${NAME}`);
    const url = new URL(testDatabaseUrl());
    url.pathname = `/${NAME}`;
    await runMigrations({ url: url.toString(), poolMax: 1 });
    pool = new Pool({ connectionString: url.toString(), max: 1 });
    // Dropping the database with (force) at the end may still find a connection of this pool
    // closing: the server then terminates it (57P01), which is expected and nothing else is.
    pool.on('error', (error: Error & { code?: string }) => {
      if (error.code !== '57P01') {
        throw error;
      }
    });
  });

  afterAll(async () => {
    await pool.end();
    await admin.query(`drop database if exists ${NAME} with (force)`);
    await admin.end();
  });

  it('has the default application only, once migrated', async () => {
    const { rows } = await pool.query('select id, slug from applications');
    expect(rows).toEqual([{ id: DEFAULT_APPLICATION_ID, slug: DEFAULT_APPLICATION_SLUG }]);
  });

  it("names the transaction's application, none when none is set", async () => {
    const client = await pool.connect();
    try {
      // Fails closed (#324): never the default application by omission.
      const unset = await client.query('select current_application_id() as id');
      expect(unset.rows[0].id).toBeNull();
      await client.query('begin');
      await client.query(`select set_config('app.application_id', '', true)`);
      expect((await client.query('select current_application_id() as id')).rows[0].id).toBeNull();
      await client.query(
        `select set_config('app.application_id', 'app_40000000000000000000000000', true)`,
      );
      expect((await client.query('select current_application_id() as id')).rows[0].id).toBe(
        'app_40000000000000000000000000',
      );
    } finally {
      await client.query('rollback');
      client.release();
    }
  });

  it('gives a new row the application it is written for', async () => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      // The table owner, outside any organization's context: the policies stay out of the way.
      await client.query(`select set_config('app.cross_tenant', 'on', true)`);
      await client.query(`savepoint unset`);
      // Outside any application, a row has none, so it is refused.
      await expect(
        client.query(
          `insert into organizations (id, kind, created_by, created_at, updated_at) values ('org_0', 'PERSONAL', 'acc_0', now(), now())`,
        ),
      ).rejects.toMatchObject({ code: '23502' });
      await client.query(`rollback to savepoint unset`);
      await client.query(
        `select set_config('app.application_id', '${DEFAULT_APPLICATION_ID}', true)`,
      );
      await client.query(
        `insert into organizations (id, kind, created_by, created_at, updated_at) values ('org_1', 'PERSONAL', 'acc_1', now(), now())`,
      );
      await client.query(
        `select set_config('app.application_id', 'app_40000000000000000000000000', true)`,
      );
      await client.query(
        `insert into organizations (id, kind, created_by, created_at, updated_at) values ('org_2', 'PERSONAL', 'acc_2', now(), now())`,
      );
      const { rows } = await client.query(
        'select id, application_id from organizations order by id',
      );
      expect(rows).toEqual([
        { id: 'org_1', application_id: DEFAULT_APPLICATION_ID },
        { id: 'org_2', application_id: 'app_40000000000000000000000000' },
      ]);
    } finally {
      await client.query('rollback');
      client.release();
    }
  });

  it('keeps slugs unique', async () => {
    await expect(
      pool.query(
        `insert into applications (id, slug, name) values ('app_10000000000000000000000000', $1, 'Other')`,
        [DEFAULT_APPLICATION_SLUG],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it.each(['', 'Example', '-example', 'example-', 'idea_jury', 'a'.repeat(64)])(
    'refuses the slug %j, which could not name the application in a console path',
    async (slug) => {
      await expect(
        pool.query(
          `insert into applications (id, slug, name) values ('app_20000000000000000000000000', $1, 'Other')`,
          [slug],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    },
  );

  it.each(['example', 'sample-app', 'a', '0a'])('accepts the slug %j', async (slug) => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(
        `insert into applications (id, slug, name) values ('app_30000000000000000000000000', $1, 'Other')`,
        [slug],
      );
    } finally {
      await client.query('rollback');
      client.release();
    }
  });
});
