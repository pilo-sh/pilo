import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AttemptCounter } from '../domain/attempt-counter.js';
import { IdentitySettings } from '../domain/identity-settings.js';
import { ATTEMPT_POLICIES } from '../domain/identity.constants.js';
import { PostgresAccountRepository } from './postgres-account.repository.js';
import { PostgresAttemptCounterRepository } from './postgres-attempt-counter.repository.js';
import { PostgresIdentitySettingsRepository } from './postgres-identity-settings.repository.js';

const now = new Date('2026-10-01T10:00:00.000Z');

describe('identity repositories', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const accounts = new PostgresAccountRepository(db);
  const counters = new PostgresAttemptCounterRepository(db);
  const settings = new PostgresIdentitySettingsRepository(db);

  const insertUser = (id: string, email: string, verified: boolean) =>
    pool.query(
      `insert into auth_users (id, email, email_verified, first_name, locale, access, created_at, updated_at)
       values ($1, $2, $3, 'Ada', 'fr', 'GRANTED', now(), now())`,
      [id, email, verified],
    );

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('maps accounts and saves profile and access changes', async () => {
    await insertUser('usr_1', 'ada@example.com', true);
    const account = await accounts.findByEmail('ada@example.com');
    expect(account?.toState()).toMatchObject({ id: 'usr_1', firstName: 'Ada', access: 'GRANTED' });
    account?.changeProfile({ firstName: 'Grace', avatarUrl: 'https://cdn.example.com/g.png' }, now);
    account?.changeAccess('WAITLIST', now);
    if (account) {
      await accounts.save(account);
    }
    expect((await accounts.findById('usr_1'))?.toState()).toMatchObject({
      firstName: 'Grace',
      avatarUrl: 'https://cdn.example.com/g.png',
      access: 'WAITLIST',
    });
  });

  it('lists accounts newest first by email prefix and access, with their sign-in methods', async () => {
    await insertUser('usr_1', 'ada@example.com', true);
    await insertUser('usr_2', 'adam@example.com', true);
    await insertUser('usr_3', 'a_b@example.com', true);
    await pool.query(`update auth_users set access = 'WAITLIST' where id = 'usr_2'`);
    await pool.query(
      `insert into auth_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at)
       values ('cred_1', 'usr_1', 'credential', 'usr_1', 'hash', now(), now()),
              ('oa_1', '4242', 'google', 'usr_1', null, now() + interval '1 second', now())`,
    );
    const ids = async (criteria: Parameters<typeof accounts.list>[0]) =>
      (await accounts.list(criteria)).map((account) => account.id);
    expect(await ids({ limit: 10 })).toEqual(['usr_3', 'usr_2', 'usr_1']);
    expect(await ids({ emailPrefix: 'ada', limit: 10 })).toEqual(['usr_2', 'usr_1']);
    expect(await ids({ emailPrefix: 'ada', access: 'WAITLIST', limit: 10 })).toEqual(['usr_2']);
    expect(await ids({ before: 'usr_2', limit: 10 })).toEqual(['usr_1']);
    // `_` matches itself, not any character.
    expect(await ids({ emailPrefix: 'a_', limit: 10 })).toEqual(['usr_3']);
    expect(await accounts.signInMethodsOf(['usr_1', 'usr_2'])).toEqual(
      new Map([['usr_1', ['password', 'google']]]),
    );
    expect((await accounts.findById('usr_1'))?.toState()).toMatchObject({
      emailVerifiedAt: null,
      lastSignedInAt: null,
    });
  });

  it('only deletes unverified accounts, with their credentials', async () => {
    await insertUser('usr_1', 'ada@example.com', false);
    await insertUser('usr_2', 'grace@example.com', true);
    await pool.query(
      `insert into auth_accounts (id, account_id, provider_id, user_id, password, created_at, updated_at)
       values ('cred_1', 'usr_1', 'credential', 'usr_1', 'hash', now(), now())`,
    );
    expect(await accounts.signInMethods('usr_1')).toEqual(['password']);
    await accounts.deleteUnverified('usr_1');
    await accounts.deleteUnverified('usr_2');
    expect(await accounts.findById('usr_1')).toBeNull();
    expect(await accounts.findById('usr_2')).not.toBeNull();
    const { rows } = await pool.query('select count(*)::int as count from auth_accounts');
    expect(rows[0].count).toBe(0);
  });

  it('persists attempt counters with hashed subjects', async () => {
    const counter = AttemptCounter.start('sign-in', 'ada@example.com');
    counter.recordFailure(ATTEMPT_POLICIES.signIn, now);
    await counters.save(counter);
    counter.recordFailure(ATTEMPT_POLICIES.signIn, now);
    await counters.save(counter);
    expect((await counters.find('sign-in', 'ada@example.com'))?.toState().failures).toBe(2);
    const { rows } = await pool.query('select subject_hash from authentication_attempts');
    expect(rows[0].subject_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('stores the single settings row', async () => {
    expect((await settings.get()).signUpAccess).toBe('GRANTED');
    const updated = IdentitySettings.initial();
    updated.change(
      {
        signUpAccess: 'WAITLIST',
        passwordResetUrlTemplate: 'https://app.example.com/reset?t={token}',
      },
      now,
    );
    await settings.save(updated);
    await settings.save(updated);
    expect((await settings.get()).toState()).toEqual({
      signUpAccess: 'WAITLIST',
      passwordResetUrlTemplate: 'https://app.example.com/reset?t={token}',
      updatedAt: now,
    });
  });
});
