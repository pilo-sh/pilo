import { Pool } from 'pg';
import { testDatabaseUrl } from '@pilo-platform/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { runMigrations } from './migrations.js';

// Migration test on a fresh database (docs/TESTING.md → Migration tests).
describe('runMigrations', () => {
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  const url = new URL(testDatabaseUrl());
  url.pathname = '/migrations_test';

  afterAll(async () => {
    await admin.query('drop database if exists migrations_test with (force)');
    await admin.end();
  });

  it('creates the schema on an empty database and can run again', async () => {
    await admin.query('create database migrations_test');
    await runMigrations({ url: url.toString(), poolMax: 1 });
    await runMigrations({ url: url.toString(), poolMax: 1 });

    const pool = new Pool({ connectionString: url.toString(), max: 1 });
    const { rows } = await pool.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public' order by tablename`,
    );
    await pool.end();
    expect(rows.map((row) => row.tablename)).toEqual([
      'api_keys',
      'contact_messages',
      'contact_settings',
      'contact_topics',
      'early_access_profiles',
      'early_access_requests',
      'early_access_settings',
      'email_settings',
      'email_templates',
      'rate_limit_counters',
    ]);
  });
});
