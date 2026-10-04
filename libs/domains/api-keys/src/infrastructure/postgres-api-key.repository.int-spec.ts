import { createDatabaseConnection } from '@pilo-platform/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ApiKey } from '../domain/api-key.js';
import { PostgresApiKeyRepository } from './postgres-api-key.repository.js';

const now = new Date('2026-10-01T10:00:00.000Z');
const key = () => ApiKey.create({ id: 'key_01', name: 'BFF', prefix: 'sk_a', hash: 'h1', now });

describe('PostgresApiKeyRepository', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const repository = new PostgresApiKeyRepository(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('stores, finds by hash and revokes', async () => {
    const apiKey = key();
    await repository.insert(apiKey);
    expect((await repository.findByHash('h1'))?.toState()).toEqual(apiKey.toState());
    apiKey.revoke(now);
    await repository.update(apiKey);
    expect((await repository.findById('key_01'))?.isActive).toBe(false);
    expect(await repository.list()).toHaveLength(1);
  });

  it('only refreshes a stale lastUsedAt', async () => {
    await repository.insert(key());
    const first = new Date('2026-10-01T11:00:00.000Z');
    await repository.touchLastUsed('key_01', first, first);
    const second = new Date('2026-10-01T11:01:00.000Z');
    await repository.touchLastUsed('key_01', second, new Date('2026-10-01T10:56:00.000Z'));
    expect((await repository.findById('key_01'))?.toState().lastUsedAt).toEqual(first);
  });
});
