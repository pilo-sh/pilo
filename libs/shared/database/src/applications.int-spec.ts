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
