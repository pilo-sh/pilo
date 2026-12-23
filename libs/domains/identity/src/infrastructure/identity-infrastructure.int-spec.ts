import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AttemptCounter } from '../domain/attempt-counter.js';
import { IdentitySettings } from '../domain/identity-settings.js';
import { ATTEMPT_POLICIES } from '../domain/identity.constants.js';
import { PostgresAccountRepository } from './postgres-account.repository.js';
import { PostgresAttemptCounterRepository } from './postgres-attempt-counter.repository.js';
import { PostgresIdentitySettingsRepository } from './postgres-identity-settings.repository.js';
import { PostgresTwoFactorChallengeRepository } from './postgres-two-factor-challenge.repository.js';
import { PostgresTwoFactorRepository } from './postgres-two-factor.repository.js';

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
  const twoFactors = new PostgresTwoFactorRepository(db);
  const challenges = new PostgresTwoFactorChallengeRepository(db);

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
      await accounts.saveProfile(account);
      await accounts.saveStanding(account);
    }
    expect((await accounts.findById('usr_1'))?.toState()).toMatchObject({
      firstName: 'Grace',
      avatarUrl: 'https://cdn.example.com/g.png',
      access: 'WAITLIST',
    });
  });

  it('never lets a profile write undo a suspension, nor a suspension undo a profile (#497)', async () => {
    await insertUser('usr_1', 'ada@example.com', true);
    // The person's request read the account before the admin suspended it.
    const stale = await accounts.findById('usr_1');
    const admin = await accounts.findById('usr_1');
    admin?.suspend(now);
    if (admin) {
      await accounts.saveStanding(admin);
    }
    stale?.changeProfile({ firstName: 'Grace' }, now);
    if (stale) {
      await accounts.saveProfile(stale);
    }
    expect((await accounts.findById('usr_1'))?.toState()).toMatchObject({
      firstName: 'Grace',
      suspendedAt: now,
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

  it('describes the sign-in methods of an account and unlinks a provider, never the last one (#424)', async () => {
    await insertUser('usr_1', 'ada@example.com', true);
    await insertUser('usr_2', 'grace@example.com', true);
    await pool.query(
      `insert into auth_accounts (id, account_id, provider_id, user_id, password, provider_email, created_at, updated_at)
       values ('cred_1', 'usr_1', 'credential', 'usr_1', 'hash', null, '2026-10-01T10:00:00Z', now()),
              ('oa_2', '77', 'google', 'usr_1', null, 'ada@google.test', '2026-10-03T10:00:00Z', now()),
              ('oa_1', '4242', 'github', 'usr_1', null, null, '2026-10-02T10:00:00Z', now()),
              ('oa_3', '4243', 'github', 'usr_2', null, 'grace@github.test', '2026-10-02T10:00:00Z', now()),
              ('oa_4', '78', 'google', 'usr_2', null, 'grace@google.test', '2026-10-03T10:00:00Z', now())`,
    );
    expect(await accounts.describeSignInMethods('usr_1')).toEqual({
      password: true,
      providers: [
        { provider: 'github', email: null, linkedAt: new Date('2026-10-02T10:00:00Z') },
        {
          provider: 'google',
          email: 'ada@google.test',
          linkedAt: new Date('2026-10-03T10:00:00Z'),
        },
      ],
    });
    expect(await accounts.describeSignInMethods('usr_unknown')).toEqual({
      password: false,
      providers: [],
    });

    // Its own providers only, and never the password.
    expect(await accounts.unlinkProvider('usr_1', 'gitlab')).toBe('not-linked');
    expect(await accounts.unlinkProvider('usr_1', 'credential')).toBe('not-linked');
    expect(await accounts.unlinkProvider('usr_1', 'github')).toBe('unlinked');
    expect(await accounts.unlinkProvider('usr_1', 'google')).toBe('unlinked');
    expect(await accounts.signInMethods('usr_1')).toEqual(['password']);
    expect(await accounts.signInMethods('usr_2')).toEqual(['github', 'google']);

    // No password: two removals at once leave one provider.
    const outcomes = await Promise.all([
      accounts.unlinkProvider('usr_2', 'github'),
      accounts.unlinkProvider('usr_2', 'google'),
    ]);
    expect(outcomes.toSorted()).toEqual(['last-method', 'unlinked']);
    expect(await accounts.signInMethods('usr_2')).toHaveLength(1);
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

  it('counts an attempt before it is checked, whatever the number sent at once (#432)', async () => {
    const policy = ATTEMPT_POLICIES.twoFactorCode;
    // Twelve at once: five are counted, the fifth locks, the others are refused unchecked.
    const burst = await Promise.all(
      Array.from({ length: 12 }, () => counters.reserve(policy, 'usr_1', now)),
    );
    expect(
      burst.flatMap((one) => (one.allowed ? [one.failures] : [])).toSorted((a, b) => a - b),
    ).toEqual([1, 2, 3, 4, 5]);
    expect(burst.filter((one) => !one.allowed)).toEqual(
      Array.from({ length: 7 }, () => ({ allowed: false, retryAfterSeconds: 900 })),
    );
    const locked = await counters.find(policy.scope, 'usr_1');
    expect(locked?.toState()).toMatchObject({
      failures: 5,
      lockedUntil: new Date(now.getTime() + 900_000),
    });
    // Another subject and another scope are not held.
    expect(await counters.reserve(policy, 'usr_2', now)).toEqual({ allowed: true, failures: 1 });
    expect(await counters.reserve(ATTEMPT_POLICIES.signIn, 'usr_1', now)).toEqual({
      allowed: true,
      failures: 1,
    });
    // Still locked a second before the end, with the time left; counted from one again after.
    const almost = new Date(now.getTime() + 899_000);
    expect(await counters.reserve(policy, 'usr_1', almost)).toEqual({
      allowed: false,
      retryAfterSeconds: 1,
    });
    const after = new Date(now.getTime() + 900_000);
    expect(await counters.reserve(policy, 'usr_1', after)).toEqual({ allowed: true, failures: 1 });
    expect(await counters.reserve(policy, 'usr_1', after)).toEqual({ allowed: true, failures: 2 });
    // A right attempt starts the count over.
    const counter = await counters.find(policy.scope, 'usr_1');
    counter?.reset();
    if (counter) {
      await counters.save(counter);
    }
    expect(await counters.reserve(policy, 'usr_1', after)).toEqual({ allowed: true, failures: 1 });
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
      // Today's lifetimes until an admin changes them (ADR-028 § 5).
      sessions: { idleDays: 30, maxDays: null, extendAfterHours: 24 },
      updatedAt: now,
    });
  });
  it('keeps the two-factor state of an account, each change settled by one statement (#432)', async () => {
    await insertUser('usr_1', 'ada@example.com', true);
    await insertUser('usr_2', 'grace@example.com', true);
    expect(await twoFactors.find('usr_1')).toBeNull();
    expect((await accounts.findById('usr_1'))?.twoFactor).toBe(false);

    // A pending setup is replaced, and is not two-factor yet.
    expect(await twoFactors.savePending('usr_1', 'enc:first', now)).toBe(true);
    expect(await twoFactors.savePending('usr_1', 'enc:second', now)).toBe(true);
    expect(await twoFactors.find('usr_1')).toEqual({
      accountId: 'usr_1',
      encryptedSecret: 'enc:second',
      enabledAt: null,
      lastUsedStep: null,
      recoveryCodeHashes: [],
    });
    expect((await accounts.findById('usr_1'))?.twoFactor).toBe(false);
    expect(await twoFactors.acceptStep('usr_1', 100, now)).toBe(false);
    expect(await twoFactors.replaceRecoveryCodes('usr_1', ['h'], now)).toBe(false);
    expect(await twoFactors.spendRecoveryCode('usr_1', 'h', now)).toBeNull();

    // Turned on once, even by two requests at once.
    const enabled = await Promise.all([
      twoFactors.enable('usr_1', 100, ['h1', 'h2', 'h3'], now),
      twoFactors.enable('usr_1', 100, ['x1', 'x2', 'x3'], now),
    ]);
    expect(enabled.toSorted()).toEqual([false, true]);
    expect(await twoFactors.enable('usr_2', 100, ['h'], now)).toBe(false);
    expect(await twoFactors.savePending('usr_1', 'enc:third', now)).toBe(false);
    const on = await twoFactors.find('usr_1');
    expect(on).toMatchObject({ encryptedSecret: 'enc:second', enabledAt: now, lastUsedStep: 100 });
    expect(on?.recoveryCodeHashes).toHaveLength(3);

    // The account says so, wherever it is read.
    expect((await accounts.findById('usr_1'))?.twoFactor).toBe(true);
    expect((await accounts.findByEmail('ada@example.com'))?.twoFactor).toBe(true);
    expect(
      (await accounts.findByIds(['usr_1', 'usr_2']))
        .map((one) => [one.id, one.twoFactor])
        .toSorted(),
    ).toEqual([
      ['usr_1', true],
      ['usr_2', false],
    ]);
    expect((await accounts.list({ limit: 10 })).map((one) => [one.id, one.twoFactor])).toEqual([
      ['usr_2', false],
      ['usr_1', true],
    ]);

    // A step is accepted once, and never an earlier one; two requests with one code: one passes.
    expect(await twoFactors.acceptStep('usr_1', 100, now)).toBe(false);
    expect(await twoFactors.acceptStep('usr_1', 99, now)).toBe(false);
    const accepted = await Promise.all([
      twoFactors.acceptStep('usr_1', 101, now),
      twoFactors.acceptStep('usr_1', 101, now),
    ]);
    expect(accepted.toSorted()).toEqual([false, true]);
    expect(await twoFactors.acceptStep('usr_1', 103, now)).toBe(true);
    expect(await twoFactors.acceptStep('usr_1', 102, now)).toBe(false);

    // A recovery code is spent once, even by two requests at once.
    const [h1] = on?.recoveryCodeHashes ?? [];
    const spent = await Promise.all([
      twoFactors.spendRecoveryCode('usr_1', h1!, now),
      twoFactors.spendRecoveryCode('usr_1', h1!, now),
    ]);
    expect(spent.toSorted()).toEqual([2, null]);
    expect(await twoFactors.spendRecoveryCode('usr_1', 'unknown', now)).toBeNull();
    expect(await twoFactors.replaceRecoveryCodes('usr_1', ['n1', 'n2'], now)).toBe(true);
    expect((await twoFactors.find('usr_1'))?.recoveryCodeHashes).toEqual(['n1', 'n2']);

    expect(await twoFactors.delete('usr_1')).toMatchObject({ accountId: 'usr_1', enabledAt: now });
    expect(await twoFactors.delete('usr_1')).toBeNull();
    expect((await accounts.findById('usr_1'))?.twoFactor).toBe(false);
  });

  it('keeps pending tokens as digests, spent once, and forgets them with the account (#432)', async () => {
    await insertUser('usr_1', 'ada@example.com', true);
    await insertUser('usr_2', 'grace@example.com', true);
    const later = new Date(now.getTime() + 300_000);
    const challenge = (tokenHash: string, accountId: string, expiresAt = later) => ({
      tokenHash,
      accountId,
      firstStep: 'password',
      failures: 0,
      expiresAt,
    });
    await challenges.create(challenge('sha256:a', 'usr_1'), now);
    await challenges.create(challenge('sha256:b', 'usr_2'), now);
    expect(await challenges.find('sha256:a')).toEqual(challenge('sha256:a', 'usr_1'));
    expect(await challenges.find('sha256:unknown')).toBeNull();

    // A try is taken by the database before a code is checked: of eight requests at once five
    // get one, and no more ever.
    const tries = await Promise.all(
      Array.from({ length: 8 }, () => challenges.spendTry('sha256:a', 5)),
    );
    expect(tries.toSorted()).toEqual([1, 2, 3, 4, 5, null, null, null]);
    expect(await challenges.spendTry('sha256:a', 5)).toBeNull();
    expect(await challenges.spendTry('sha256:unknown', 5)).toBeNull();
    expect((await challenges.find('sha256:a'))?.failures).toBe(5);
    expect((await challenges.find('sha256:b'))?.failures).toBe(0);

    // Spent by one request only.
    const consumed = await Promise.all([
      challenges.consume('sha256:a'),
      challenges.consume('sha256:a'),
    ]);
    expect(consumed.toSorted()).toEqual([false, true]);
    expect(await challenges.find('sha256:a')).toBeNull();

    // A new challenge forgets the account's expired ones, and nobody else's.
    await challenges.create(challenge('sha256:old', 'usr_1', now), now);
    await challenges.create(challenge('sha256:other-old', 'usr_2', now), now);
    await challenges.create(challenge('sha256:new', 'usr_1'), later);
    const left = await pool.query('select token_hash from auth_two_factor_challenges order by 1');
    expect(left.rows.map((row: { token_hash: string }) => row.token_hash)).toEqual([
      'sha256:b',
      'sha256:new',
      'sha256:other-old',
    ]);
    await challenges.deleteOf('usr_2');
    expect(await challenges.find('sha256:b')).toBeNull();
    expect(await challenges.find('sha256:new')).not.toBeNull();

    // Both tables go with the account.
    await twoFactors.savePending('usr_1', 'enc:s', now);
    await accounts.delete('usr_1');
    const counts = await pool.query(
      `select (select count(*)::int from auth_two_factors) as enrolments,
              (select count(*)::int from auth_two_factor_challenges) as challenges`,
    );
    expect(counts.rows[0]).toEqual({ enrolments: 0, challenges: 0 });
  });
});
