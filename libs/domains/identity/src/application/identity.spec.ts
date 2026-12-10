import { RateLimitExceededError } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import {
  AccountAlreadyExistsError,
  AccountDeletionBlockedError,
  AccountNotFoundError,
  AccountSuspendedError,
  AttemptsLockedError,
  CodeExpiredError,
  EmailNotVerifiedError,
  InvalidCodeError,
  InvalidCredentialsError,
  SessionInvalidError,
} from '../domain/errors.js';
import { ChangeAccountAccess } from './change-account-access.js';
import { CheckEmail } from './check-email.js';
import { GetAccounts } from './get-accounts.js';
import { GetCurrentSession } from './get-current-session.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import { ResendVerificationCode } from './resend-verification-code.js';
import { SignIn } from './sign-in.js';
import { SignOut } from './sign-out.js';
import { ResolveSignUpAccess } from './resolve-sign-up-access.js';
import { SignUp } from './sign-up.js';
import {
  CountingRateLimiter,
  InMemoryAccountReferences,
  InMemorySignUpInvitations,
  InMemoryAttemptCounters,
  InMemoryIdentity,
  InMemoryIdentitySettings,
  secondStepOf,
} from './testing.js';
import { UpdateMyProfile } from './update-my-profile.js';
import { VerifySignUpCode } from './verify-sign-up-code.js';
import { DeleteAccount } from './delete-account.js';
import { ManageAccount } from './manage-account.js';

const ip = '203.0.113.7';
const signUpInput = {
  email: ' Ada@Example.com ',
  password: 'correct-horse',
  firstName: 'Ada',
  locale: 'fr',
  clientIp: ip,
};

function setup() {
  let now = new Date('2026-10-01T10:00:00Z');
  const clock = () => now;
  const identity = new InMemoryIdentity(clock);
  const counters = new InMemoryAttemptCounters();
  const settings = new InMemoryIdentitySettings();
  const rateLimiter = new CountingRateLimiter();
  const references = new InMemoryAccountReferences();
  const invitations = new InMemorySignUpInvitations();
  return {
    invitations,
    identity,
    counters,
    settings,
    rateLimiter,
    advance: (seconds: number) => {
      now = new Date(now.getTime() + seconds * 1000);
    },
    signUp: new SignUp(
      identity,
      identity,
      new ResolveSignUpAccess(settings, invitations),
      rateLimiter,
    ),
    resend: new ResendVerificationCode(identity, identity, rateLimiter),
    verify: new VerifySignUpCode(
      identity,
      identity,
      counters,
      rateLimiter,
      secondStepOf(identity, clock),
      clock,
    ),
    signIn: new SignIn(
      identity,
      identity,
      counters,
      rateLimiter,
      secondStepOf(identity, clock),
      clock,
    ),
    signOut: new SignOut(identity),
    session: new GetCurrentSession(identity, identity),
    checkEmail: new CheckEmail(identity, rateLimiter),
    manage: new ManageAccount(identity, identity, clock),
    references,
    deleteAccount: new DeleteAccount(identity, references),
  };
}

async function signedUp(context: ReturnType<typeof setup>) {
  await context.signUp.execute(signUpInput);
  const code = context.identity.sentCodes.at(-1) ?? '';
  return context.verify.execute({ email: 'ada@example.com', code, clientIp: ip });
}

describe('sign-up', () => {
  it('creates an unverified account, emails a code, then signs in on verification', async () => {
    const context = setup();
    const result = await context.signUp.execute(signUpInput);
    expect(result).toEqual({ email: 'ada@example.com', retryAfterSeconds: 60 });
    expect(await context.checkEmail.execute({ email: 'ada@example.com', clientIp: ip })).toEqual({
      exists: true,
      emailVerified: false,
      methods: ['password'],
    });

    const signedIn = await context.verify.execute({
      email: 'ada@example.com',
      code: context.identity.sentCodes.at(-1) ?? '',
      clientIp: ip,
    });
    expect(signedIn.account.toState()).toMatchObject({
      email: 'ada@example.com',
      emailVerified: true,
      access: 'GRANTED',
    });
    const current = await context.session.execute({ sessionToken: signedIn.session.token });
    expect(current.account.id).toBe(signedIn.account.id);
  });

  it('applies the instance access for new accounts', async () => {
    const context = setup();
    context.settings.state = { ...context.settings.state, signUpAccess: 'WAITLIST' };
    expect((await signedUp(context)).account.toState().access).toBe('WAITLIST');
  });

  it('grants an address invited ahead of its sign-up, whatever the instance access (#221)', async () => {
    const context = setup();
    context.settings.state = { ...context.settings.state, signUpAccess: 'WAITLIST' };
    context.invitations.emails.add('ada@example.com');
    expect((await signedUp(context)).account.toState().access).toBe('GRANTED');
  });

  it('refuses an address that already has a verified account', async () => {
    const context = setup();
    await signedUp(context);
    context.rateLimiter.forget(IDENTITY_RATE_LIMITS.codePerEmail.name);
    await expect(context.signUp.execute(signUpInput)).rejects.toThrow(AccountAlreadyExistsError);
  });

  it('replaces an abandoned sign-up', async () => {
    const context = setup();
    await context.signUp.execute(signUpInput);
    context.rateLimiter.forget(IDENTITY_RATE_LIMITS.codePerEmail.name);
    await context.signUp.execute({ ...signUpInput, firstName: 'Grace' });
    expect(context.identity.accounts.size).toBe(1);
    expect([...context.identity.accounts.values()][0]?.firstName).toBe('Grace');
  });

  it('sends at most one code per minute', async () => {
    const context = setup();
    await context.signUp.execute(signUpInput);
    await expect(
      context.resend.execute({ email: 'ada@example.com', clientIp: '203.0.113.7' }),
    ).rejects.toThrow(RateLimitExceededError);
    context.rateLimiter.forget(IDENTITY_RATE_LIMITS.codePerEmail.name);
    await context.resend.execute({ email: 'ada@example.com', clientIp: '203.0.113.7' });
    expect(context.identity.sentCodes).toHaveLength(2);
  });

  it('counts the codes one visitor address asks for, whatever the addresses (#395)', async () => {
    const context = setup();
    const { limit } = IDENTITY_RATE_LIMITS.codeResendPerIp;
    for (let attempt = 0; attempt < limit; attempt += 1) {
      await context.resend.execute({
        email: `nobody${attempt}@example.com`,
        clientIp: '203.0.113.7',
      });
    }
    await expect(
      context.resend.execute({ email: 'another@example.com', clientIp: '203.0.113.7' }),
    ).rejects.toBeInstanceOf(RateLimitExceededError);
    await context.resend.execute({ email: 'another@example.com', clientIp: '203.0.113.8' });
  });

  it('locks the address for 15 minutes after 3 wrong codes', async () => {
    const context = setup();
    await context.signUp.execute(signUpInput);
    const attempt = () =>
      context.verify.execute({ email: 'ada@example.com', code: '000000', clientIp: ip });
    await expect(attempt()).rejects.toMatchObject({ remainingAttempts: 2 });
    await expect(attempt()).rejects.toThrow(InvalidCodeError);
    await expect(attempt()).rejects.toMatchObject({ retryAfterSeconds: 900 });
    const code = context.identity.sentCodes.at(-1) ?? '';
    await expect(
      context.verify.execute({ email: 'ada@example.com', code, clientIp: ip }),
    ).rejects.toThrow(AttemptsLockedError);
    context.advance(900);
    await expect(
      context.verify.execute({ email: 'ada@example.com', code, clientIp: ip }),
    ).resolves.toBeDefined();
  });

  it('reports expired codes', async () => {
    const context = setup();
    await context.signUp.execute(signUpInput);
    context.identity.expiredCodes.add('ada@example.com');
    await expect(
      context.verify.execute({ email: 'ada@example.com', code: '123456', clientIp: ip }),
    ).rejects.toThrow(CodeExpiredError);
  });
});

describe('sign-in', () => {
  it('signs in and out', async () => {
    const context = setup();
    await signedUp(context);
    const { session } = await context.signIn.execute({
      email: 'ada@example.com',
      password: 'correct-horse',
      clientIp: ip,
    });
    await context.signOut.execute({ sessionToken: session.token });
    await expect(context.session.execute({ sessionToken: session.token })).rejects.toThrow(
      SessionInvalidError,
    );
  });

  it('locks after 5 wrong passwords for 60 seconds, unknown addresses included', async () => {
    const context = setup();
    await signedUp(context);
    const attempt = (password: string, email = 'ada@example.com') =>
      context.signIn.execute({ email, password, clientIp: ip });
    for (const remaining of [4, 3, 2, 1]) {
      await expect(attempt('wrong')).rejects.toMatchObject({ remainingAttempts: remaining });
    }
    await expect(attempt('wrong')).rejects.toMatchObject({ retryAfterSeconds: 60 });
    await expect(attempt('correct-horse')).rejects.toThrow(AttemptsLockedError);
    context.advance(60);
    await expect(attempt('correct-horse')).resolves.toBeDefined();

    await expect(attempt('wrong', 'nobody@example.com')).rejects.toThrow(InvalidCredentialsError);
  });

  it('asks for verification when the email is not verified', async () => {
    const context = setup();
    await context.signUp.execute(signUpInput);
    await expect(
      context.signIn.execute({ email: 'ada@example.com', password: 'correct-horse', clientIp: ip }),
    ).rejects.toThrow(EmailNotVerifiedError);
  });
});

describe('account', () => {
  it('updates the own profile and lets the admin change access', async () => {
    const context = setup();
    const { session, account } = await signedUp(context);
    const updated = await new UpdateMyProfile(context.identity, context.identity).execute({
      sessionToken: session.token,
      changes: { firstName: 'Ada L.', locale: 'en' },
    });
    expect(updated.toState()).toMatchObject({ firstName: 'Ada L.', locale: 'en' });
    const changed = await new ChangeAccountAccess(context.identity).execute({
      accountId: account.id,
      access: 'WAITLIST',
    });
    expect(changed.toState().access).toBe('WAITLIST');
  });

  it('gets accounts by id for other domains, skipping unknown ids', async () => {
    const context = setup();
    const { account } = await signedUp(context);
    const accounts = await new GetAccounts(context.identity).execute({
      accountIds: [account.id, 'usr_unknown', account.id],
    });
    expect(accounts.map((candidate) => candidate.id)).toEqual([account.id]);
  });
});

describe('admin account actions (#216)', () => {
  it('suspends: ends the sessions and refuses every sign-in until reinstated', async () => {
    const context = setup();
    const { session, account } = await signedUp(context);
    const suspended = await context.manage.suspend(account.id);
    expect(suspended.toState().suspendedAt).toEqual(new Date('2026-10-01T10:00:00Z'));
    await expect(context.session.execute({ sessionToken: session.token })).rejects.toBeInstanceOf(
      SessionInvalidError,
    );
    await expect(
      context.signIn.execute({
        email: 'ada@example.com',
        password: signUpInput.password,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(AccountSuspendedError);
    // The session the refused sign-in created is ended at once.
    expect(context.identity.sessions.size).toBe(0);
    // Suspending again keeps the first date.
    context.advance(60);
    expect((await context.manage.suspend(account.id)).toState().suspendedAt).toEqual(
      new Date('2026-10-01T10:00:00Z'),
    );

    await context.manage.reinstate(account.id);
    const back = await context.signIn.execute({
      email: 'ada@example.com',
      password: signUpInput.password,
      clientIp: ip,
    });
    expect(back.account.toState().suspendedAt).toBeNull();
    await expect(
      context.session.execute({ sessionToken: back.session.token }),
    ).resolves.toBeDefined();
  });

  it('ends every session of an account, and knows no unknown account', async () => {
    const context = setup();
    const { session, account } = await signedUp(context);
    await context.manage.endSessions(account.id);
    await expect(context.session.execute({ sessionToken: session.token })).rejects.toBeInstanceOf(
      SessionInvalidError,
    );
    await expect(context.manage.suspend('usr_unknown')).rejects.toBeInstanceOf(
      AccountNotFoundError,
    );
  });
});

describe('admin account deletion (#216)', () => {
  it('lets the other domains go, then deletes the account and its sessions', async () => {
    const context = setup();
    const { session, account } = await signedUp(context);
    await context.deleteAccount.execute(account.id);
    expect(context.references.released).toEqual([{ accountId: account.id, actorAccountId: null }]);
    expect(await context.identity.findById(account.id)).toBeNull();
    await expect(context.session.execute({ sessionToken: session.token })).rejects.toBeInstanceOf(
      SessionInvalidError,
    );
    await expect(context.deleteAccount.execute(account.id)).rejects.toBeInstanceOf(
      AccountNotFoundError,
    );
  });

  it('refuses while another domain holds the account, and changes nothing', async () => {
    const context = setup();
    const { account } = await signedUp(context);
    const organizations = [{ id: 'org_ada', kind: 'PERSONAL', name: null }];
    context.references.blocks.set(account.id, {
      blocker: 'HAS_ACTIVE_SUBSCRIPTIONS',
      organizations,
    });
    const refused = context.deleteAccount.execute(account.id);
    await expect(refused).rejects.toBeInstanceOf(AccountDeletionBlockedError);
    await expect(refused).rejects.toMatchObject({
      blocker: 'HAS_ACTIVE_SUBSCRIPTIONS',
      organizations,
    });
    expect(context.references.released).toEqual([]);
    expect(await context.identity.findById(account.id)).not.toBeNull();
  });
});
