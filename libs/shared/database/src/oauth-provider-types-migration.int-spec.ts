import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { closePool, testDatabaseUrl } from '@pilo/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_FOLDER } from './database.constants.js';

function statements(prefix: string): string[] {
  const file = readdirSync(MIGRATIONS_FOLDER).find((name) => name.startsWith(prefix)) ?? '';
  return readFileSync(join(MIGRATIONS_FOLDER, file), 'utf8')
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

// Upgrade test (docs/TESTING.md): providers configured with migration 0005 survive 0006.
describe('migration 0006 (OAuth provider types)', () => {
  const admin = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
  const url = new URL(testDatabaseUrl());
  url.pathname = '/oauth_upgrade_test';

  afterAll(async () => {
    await admin.query('drop database if exists oauth_upgrade_test with (force)');
    await admin.end();
  });

  it('backfills the type, display name and options of existing providers', async () => {
    await admin.query('create database oauth_upgrade_test');
    const pool = new Pool({ connectionString: url.toString(), max: 1 });
    for (const prefix of ['0000', '0001', '0002', '0003', '0004', '0005']) {
      for (const statement of statements(prefix)) {
        await pool.query(statement);
      }
    }
    await pool.query(
      `insert into oauth_providers (provider, client_id, client_secret_encrypted, redirect_uri, enabled, updated_at)
       values ('github', 'gh-client', 'enc:v1:x', 'https://app.example.com/auth/callback', true, now())`,
    );
    for (const statement of statements('0006')) {
      await pool.query(statement);
    }
    const { rows } = await pool.query(
      'select provider, type, display_name, options from oauth_providers',
    );
    await closePool(pool);
    expect(rows).toEqual([
      { provider: 'github', type: 'github', display_name: 'github', options: {} },
    ]);
  });
});
