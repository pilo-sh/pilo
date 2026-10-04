import { createDatabaseConnection } from '@pilo-platform/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { EarlyAccessRequest } from '../domain/early-access-request.js';
import { PostgresEarlyAccessRequestRepository } from './postgres-early-access-request.repository.js';

const now = new Date('2026-10-01T10:00:00.000Z');

function request(id: string, email: string, referralCode: string) {
  return EarlyAccessRequest.submit({
    id,
    email,
    locale: 'fr',
    referralCode,
    profile: 'AGENCY',
    now,
  });
}

describe('PostgresEarlyAccessRequestRepository', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const repository = new PostgresEarlyAccessRequestRepository(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('stores and restores a request', async () => {
    const original = request('ear_01', 'ada@example.com', 'aaaa1111');
    await expect(repository.insert(original)).resolves.toBe('inserted');
    expect((await repository.findById('ear_01'))?.toState()).toEqual(original.toState());
    expect((await repository.findByEmail('ada@example.com'))?.id).toBe('ear_01');
    expect(await repository.findById('ear_unknown')).toBeNull();
  });

  it('reports which unique value is already taken', async () => {
    await repository.insert(request('ear_01', 'ada@example.com', 'aaaa1111'));
    await expect(repository.insert(request('ear_02', 'ada@example.com', 'bbbb2222'))).resolves.toBe(
      'email_taken',
    );
    await expect(
      repository.insert(request('ear_03', 'grace@example.com', 'aaaa1111')),
    ).resolves.toBe('referral_code_taken');
  });

  it('updates the mutable fields', async () => {
    const stored = request('ear_01', 'ada@example.com', 'aaaa1111');
    await repository.insert(stored);
    const later = new Date('2026-10-02T10:00:00.000Z');
    stored.describeProject({ idea: 'An app', blocker: 'Time', now: later });
    stored.resubmit({ profile: 'SMB', locale: 'en', now: later });
    await repository.update(stored);
    expect((await repository.findById('ear_01'))?.toState()).toMatchObject({
      idea: 'An app',
      blocker: 'Time',
      profile: 'SMB',
      locale: 'en',
      referralCode: 'aaaa1111',
      updatedAt: later,
    });
  });
});
