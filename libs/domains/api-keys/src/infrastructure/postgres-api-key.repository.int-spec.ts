import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ApiKey } from '../domain/api-key.js';
import { PostgresApiKeyRepository } from './postgres-api-key.repository.js';

const now = new Date('2026-10-01T10:00:00.000Z');
const key = () =>
  ApiKey.create({
    id: 'key_01',
    name: 'BFF',
    prefix: 'sk_a',
    hash: 'h1',
    scopes: ['users.act', 'usage.write'],
    expiresAt: new Date('2027-01-01T00:00:00.000Z'),
    now,
  });

describe('PostgresApiKeyRepository', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const repository = new PostgresApiKeyRepository(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('stores, finds by hash and revokes', async () => {
    const apiKey = key();
    await repository.insert(apiKey);
    const presented = await repository.findByHash('h1');
    expect(presented?.apiKey.toState()).toEqual(apiKey.toState());
    expect(presented?.applicationId).toBe(DEFAULT_APPLICATION_ID);
    apiKey.revoke(now);
    await repository.update(apiKey);
    expect((await repository.findById('key_01'))?.isActive).toBe(false);
    expect(await repository.list()).toHaveLength(1);
  });

  it('requires every key to name its scopes, and grants nothing for none', async () => {
    await expect(
      pool.query(
        `insert into api_keys (id, name, prefix, hash, created_at) values ('key_old', 'Old', 'sk_o', 'h0', now())`,
      ),
    ).rejects.toThrow(/scopes/);
    await pool.query(
      `insert into api_keys (id, name, prefix, hash, scopes, created_at) values ('key_none', 'None', 'sk_n', 'h2', '{}', now())`,
    );
    const empty = await repository.findById('key_none');
    expect(empty?.toState()).toMatchObject({ scopes: [], expiresAt: null });
    expect(empty?.allows('billing.manage')).toBe(false);
  });

  it('only refreshes a stale lastUsedAt', async () => {
    await repository.insert(key());
    const first = new Date('2026-10-01T11:00:00.000Z');
    await repository.touchLastUsed('key_01', DEFAULT_APPLICATION_ID, first, first);
    const second = new Date('2026-10-01T11:01:00.000Z');
    await repository.touchLastUsed(
      'key_01',
      DEFAULT_APPLICATION_ID,
      second,
      new Date('2026-10-01T10:56:00.000Z'),
    );
    expect((await repository.findById('key_01'))?.toState().lastUsedAt).toEqual(first);
  });

  // As the API runs: no application outside a scope, and a role row-level security applies to
  // (#452). The refresh must land in the key's application all the same.
  describe('as the API runs it', () => {
    const APP_ROLE = 'pilo_api_keys_last_used_test';
    const scoped = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
    scoped.pool.on('connect', (client) => {
      void client.query(`set role ${APP_ROLE}`);
    });
    const scopedRepository = new PostgresApiKeyRepository(scoped.db);

    beforeAll(async () => {
      await pool.query(`
        do $$ begin
          if not exists (select from pg_roles where rolname = '${APP_ROLE}') then
            create role ${APP_ROLE} nologin nosuperuser nobypassrls;
          end if;
        end $$;
        grant usage on schema public to ${APP_ROLE};
        grant select, insert, update, delete on all tables in schema public to ${APP_ROLE};
      `);
    });
    afterAll(async () => {
      await scoped.pool.end();
      await pool.query(`
        revoke all on all tables in schema public from ${APP_ROLE};
        revoke usage on schema public from ${APP_ROLE};
        drop role if exists ${APP_ROLE};
      `);
    });

    it('refreshes lastUsedAt in the key application, outside any request scope', async () => {
      await repository.insert(key());
      const used = new Date('2026-10-01T11:00:00.000Z');
      await scopedRepository.touchLastUsed('key_01', DEFAULT_APPLICATION_ID, used, used);
      const { rows } = await pool.query<{ last_used_at: Date | null }>(
        `select last_used_at from api_keys where id = 'key_01'`,
      );
      expect(rows[0]?.last_used_at).toEqual(used);
    });
  });
});
