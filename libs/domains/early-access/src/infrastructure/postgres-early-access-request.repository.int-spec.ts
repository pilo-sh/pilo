import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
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
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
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

  it('lists newest first with referral counts, by status and profile', async () => {
    await repository.insert(request('ear_01', 'ada@example.com', 'aaaa1111'));
    await repository.insert(
      EarlyAccessRequest.submit({
        id: 'ear_02',
        email: 'grace@example.com',
        locale: 'en',
        referralCode: 'bbbb2222',
        referredByCode: 'aaaa1111',
        now,
      }),
    );
    await repository.insert(
      EarlyAccessRequest.submit({
        id: 'ear_03',
        email: 'alan@example.com',
        locale: 'en',
        referralCode: 'cccc3333',
        referredByCode: 'aaaa1111',
        profile: 'AGENCY',
        now,
      }),
    );
    await pool.query(`update early_access_requests set invited_at = now() where id = 'ear_02'`);

    const all = await repository.list({ limit: 10 });
    expect(all.map(({ request: listed, referrals }) => [listed.id, referrals])).toEqual([
      ['ear_03', 0],
      ['ear_02', 0],
      ['ear_01', 2],
    ]);
    expect(all[1]?.request.toState().invitedAt).toBeInstanceOf(Date);
    const pending = await repository.list({ status: 'pending', limit: 10 });
    expect(pending.map((listing) => listing.request.id)).toEqual(['ear_03', 'ear_01']);
    const invited = await repository.list({ status: 'invited', limit: 10 });
    expect(invited.map((listing) => listing.request.id)).toEqual(['ear_02']);
    const agencies = await repository.list({ profile: 'AGENCY', before: 'ear_03', limit: 10 });
    expect(agencies.map((listing) => listing.request.id)).toEqual(['ear_01']);
  });

  it('updates the mutable fields', async () => {
    const stored = request('ear_01', 'ada@example.com', 'aaaa1111');
    await repository.insert(stored);
    const later = new Date('2026-10-02T10:00:00.000Z');
    stored.describeProject({ idea: 'An app', blocker: 'Time', now: later });
    stored.resubmit({ profile: 'SMB', locale: 'en', now: later });
    stored.invite(later);
    await repository.update(stored);
    expect((await repository.findById('ear_01'))?.toState()).toMatchObject({
      idea: 'An app',
      blocker: 'Time',
      profile: 'SMB',
      locale: 'en',
      referralCode: 'aaaa1111',
      invitedAt: later,
      updatedAt: later,
    });
  });
});
