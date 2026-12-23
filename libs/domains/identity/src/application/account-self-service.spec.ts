import { RateLimitExceededError } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import {
  AccountDeletionBlockedError,
  AttemptsLockedError,
  CodeExpiredError,
  EmailAlreadyUsedError,
  EmailChangeNotPendingError,
  IdentityInvalidError,
  InvalidCodeError,
  InvalidCurrentPasswordError,
  PasswordNotSetError,
  SessionInvalidError,
} from '../domain/errors.js';
import { CancelEmailChange } from './cancel-email-change.js';
import { ChangeMyPassword } from './change-my-password.js';
import { DeleteAccount } from './delete-account.js';
import { DeleteMyAccount } from './delete-my-account.js';
import { ResendEmailChangeCode } from './resend-email-change-code.js';
import { StartEmailChange } from './start-email-change.js';
import { VerifyEmailChange } from './verify-email-change.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import { ResolveSignUpAccess } from './resolve-sign-up-access.js';
import { SignIn } from './sign-in.js';
import { SignUp } from './sign-up.js';
import {
  CountingRateLimiter,
  InMemoryAccountReferences,
  InMemoryAttemptCounters,
  InMemoryIdentity,
  InMemoryIdentityNotifier,
  InMemoryIdentitySettings,
  InMemorySignUpInvitations,
  secondStepOf,
} from './testing.js';
import { VerifySignUpCode } from './verify-sign-up-code.js';

const ip = '203.0.113.7';
const password = 'correct-horse';

function setup() {
  let now = new Date('2026-12-09T10:00:00Z');
  const clock = () => now;
  const identity = new InMemoryIdentity(clock);
  const counters = new InMemoryAttemptCounters();
  const rateLimiter = new CountingRateLimiter();
  const notifier = new InMemoryIdentityNotifier();
  const references = new InMemoryAccountReferences();
  const signUp = new SignUp(
    identity,
    identity,
    new ResolveSignUpAccess(new InMemoryIdentitySettings(), new InMemorySignUpInvitations()),
    rateLimiter,
  );
  const verify = new VerifySignUpCode(
    identity,
    identity,
    counters,
    rateLimiter,
    secondStepOf(identity, clock),
    clock,
  );
  const signIn = new SignIn(
    identity,
    identity,
    counters,
    rateLimiter,
    secondStepOf(identity, clock),
    clock,
  );
  return {
    identity,
    counters,
    rateLimiter,
    notifier,
    signIn,
    signUp,
    references,
    deleteMyAccount: new DeleteMyAccount(
      identity,
      identity,
      counters,
      rateLimiter,
      new DeleteAccount(identity, references, identity),
      clock,
    ),
    startEmailChange: new StartEmailChange(identity, identity, counters, rateLimiter, clock),
    resendEmailChange: new ResendEmailChangeCode(identity, identity, rateLimiter, clock),
    verifyEmailChange: new VerifyEmailChange(
      identity,
      identity,
      counters,
      rateLimiter,
      notifier,
      clock,
    ),
    cancelEmailChange: new CancelEmailChange(identity, identity, clock),
    // Lets the next code of an account be sent now (one per minute otherwise).
    nextCode: () => rateLimiter.forget(IDENTITY_RATE_LIMITS.emailChangeCodePerAccount.name),
    latestCode: () => identity.sentEmailChangeCodes.at(-1)?.code ?? '',
    advance: (seconds: number) => {
      now = new Date(now.getTime() + seconds * 1000);
    },
    // A verified account with a session.
    person: async (email: string, firstName = 'Ada') => {
      await signUp.execute({ email, password, firstName, locale: 'fr', clientIp: ip });
      const code = identity.sentCodes.at(-1) ?? '';
      return verify.execute({ email, code, clientIp: ip });
    },
    changePassword: new ChangeMyPassword(
      identity,
      identity,
      counters,
      rateLimiter,
      notifier,
      clock,
    ),
  };
}

describe('changing the own password (#404)', () => {
  it('changes it, ends the other sessions, keeps the one used and tells the address', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const other = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });

    await context.changePassword.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      newPassword: 'brand-new-password',
      clientIp: ip,
    });

    expect(await context.identity.findSession(ada.session.token)).not.toBeNull();
    expect(await context.identity.findSession(other.session.token)).toBeNull();
    expect(context.identity.passwords.get(ada.account.id)).toBe('brand-new-password');
    expect(context.notifier.sent).toEqual([
      { type: 'password-changed', email: 'ada@example.com', firstName: 'Ada', locale: 'fr' },
    ]);
  });

  it('refuses a wrong current password, then locks the account for 60 seconds', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const other = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    const attempt = (currentPassword: string) =>
      context.changePassword.execute({
        sessionToken: ada.session.token,
        currentPassword,
        newPassword: 'brand-new-password',
        clientIp: ip,
      });

    for (const remaining of [4, 3, 2, 1]) {
      const refused = await attempt('wrong-password').catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(InvalidCurrentPasswordError);
      expect((refused as InvalidCurrentPasswordError).remainingAttempts).toBe(remaining);
    }
    const locked = await attempt('wrong-password').catch((error: unknown) => error);
    expect(locked).toBeInstanceOf(AttemptsLockedError);
    expect((locked as AttemptsLockedError).retryAfterSeconds).toBe(60);
    // Locked for the right password too, and nothing changed meanwhile.
    await expect(attempt(password)).rejects.toBeInstanceOf(AttemptsLockedError);
    expect(context.identity.passwords.get(ada.account.id)).toBe(password);
    expect(await context.identity.findSession(other.session.token)).not.toBeNull();
    expect(context.notifier.sent).toEqual([]);
    // Signing in is counted apart: the person is not locked out of it.
    await context.signIn.execute({ email: 'ada@example.com', password, clientIp: ip });

    context.advance(61);
    await attempt(password);
    expect(context.identity.passwords.get(ada.account.id)).toBe('brand-new-password');
  });

  it('counts each account apart, and limits one visitor address', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const bob = await context.person('bob@example.com', 'Bob');
    const attempt = (sessionToken: string, currentPassword: string, clientIp = ip) =>
      context.changePassword.execute({
        sessionToken,
        currentPassword,
        newPassword: 'brand-new-password',
        clientIp,
      });
    await expect(attempt(ada.session.token, 'wrong-password')).rejects.toBeInstanceOf(
      InvalidCurrentPasswordError,
    );
    const refused = await attempt(bob.session.token, 'wrong-password').catch(
      (error: unknown) => error,
    );
    expect((refused as InvalidCurrentPasswordError).remainingAttempts).toBe(4);

    const { limit } = IDENTITY_RATE_LIMITS.currentPasswordPerIp;
    context.rateLimiter.hits.set(`${IDENTITY_RATE_LIMITS.currentPasswordPerIp.name}:${ip}`, limit);
    await expect(attempt(bob.session.token, password)).rejects.toBeInstanceOf(
      RateLimitExceededError,
    );
    await attempt(bob.session.token, password, '198.51.100.9');
  });

  it('refuses an account without a password, and an invalid session', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    context.identity.passwords.delete(ada.account.id);
    const input = {
      sessionToken: ada.session.token,
      currentPassword: password,
      newPassword: 'brand-new-password',
      clientIp: ip,
    };
    await expect(context.changePassword.execute(input)).rejects.toBeInstanceOf(PasswordNotSetError);
    expect(context.counters.rows.size).toBe(0);
    await expect(
      context.changePassword.execute({ ...input, sessionToken: 'unknown' }),
    ).rejects.toBeInstanceOf(SessionInvalidError);
  });
});

const newEmail = 'ada@new.example.com';

async function pending(context: ReturnType<typeof setup>) {
  const ada = await context.person('ada@example.com');
  const sent = await context.startEmailChange.execute({
    sessionToken: ada.session.token,
    email: ' Ada@New.Example.com ',
    currentPassword: password,
    clientIp: ip,
  });
  return { ada, sent };
}
const verify = (context: ReturnType<typeof setup>, sessionToken: string, code: string) =>
  context.verifyEmailChange.execute({ sessionToken, code, clientIp: ip });

describe('changing the own email address (#404)', () => {
  it('emails a code to the new address, then changes the address and tells the old one', async () => {
    const context = setup();
    const { ada, sent } = await pending(context);
    expect(sent).toEqual({ email: newEmail, retryAfterSeconds: 60 });
    const other = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    expect(context.identity.sentEmailChangeCodes).toMatchObject([
      { accountId: ada.account.id, newEmail },
    ]);
    // Nothing changed yet: the account signs in with its address and answers the pending one.
    expect((await context.identity.findById(ada.account.id))?.toState()).toMatchObject({
      email: 'ada@example.com',
      pendingEmail: newEmail,
    });

    const changed = await verify(context, ada.session.token, context.latestCode());
    expect(changed.toState()).toMatchObject({
      id: ada.account.id,
      email: newEmail,
      emailVerified: true,
      pendingEmail: null,
    });
    expect(await context.identity.findSession(ada.session.token)).not.toBeNull();
    expect(await context.identity.findSession(other.session.token)).toBeNull();
    expect(context.notifier.sent).toEqual([
      {
        type: 'email-changed',
        previousEmail: 'ada@example.com',
        newEmail,
        firstName: 'Ada',
        locale: 'fr',
      },
    ]);
    await context.signIn.execute({ email: newEmail, password, clientIp: ip });
    // Single use.
    await expect(verify(context, ada.session.token, context.latestCode())).rejects.toBeInstanceOf(
      EmailChangeNotPendingError,
    );
  });

  it('needs the current password, limited like the password change', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const start = (currentPassword: string) =>
      context.startEmailChange.execute({
        sessionToken: ada.session.token,
        email: newEmail,
        currentPassword,
        clientIp: ip,
      });
    for (const remaining of [4, 3, 2, 1]) {
      const refused = await start('wrong-password').catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(InvalidCurrentPasswordError);
      expect((refused as InvalidCurrentPasswordError).remainingAttempts).toBe(remaining);
    }
    await expect(start('wrong-password')).rejects.toBeInstanceOf(AttemptsLockedError);
    await expect(start(password)).rejects.toBeInstanceOf(AttemptsLockedError);
    expect(context.identity.sentEmailChangeCodes).toEqual([]);
    expect((await context.identity.findById(ada.account.id))?.pendingEmail).toBeNull();
  });

  it('refuses the own address, an invalid one and an account without a password', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const start = (email: string) =>
      context.startEmailChange.execute({
        sessionToken: ada.session.token,
        email,
        currentPassword: password,
        clientIp: ip,
      });
    await expect(start('ADA@example.com')).rejects.toBeInstanceOf(IdentityInvalidError);
    await expect(start('not-an-address')).rejects.toBeInstanceOf(IdentityInvalidError);
    context.identity.passwords.delete(ada.account.id);
    await expect(start(newEmail)).rejects.toBeInstanceOf(PasswordNotSetError);
    await expect(
      context.startEmailChange.execute({
        sessionToken: 'unknown',
        email: newEmail,
        currentPassword: password,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(SessionInvalidError);
  });

  it('refuses an address a verified account holds, only to who gave the password', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    await context.person('bob@example.com', 'Bob');
    const start = (currentPassword: string) =>
      context.startEmailChange.execute({
        sessionToken: ada.session.token,
        email: 'bob@example.com',
        currentPassword,
        clientIp: ip,
      });
    // Without the password, a taken address answers like any other.
    await expect(start('wrong-password')).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
    await expect(start(password)).rejects.toBeInstanceOf(EmailAlreadyUsedError);
    expect(context.identity.sentEmailChangeCodes).toEqual([]);
    expect((await context.identity.findById(ada.account.id))?.pendingEmail).toBeNull();
  });

  it('keeps the pending change when a new one is refused', async () => {
    const context = setup();
    const { ada } = await pending(context);
    await context.person('bob@example.com', 'Bob');
    await expect(
      context.startEmailChange.execute({
        sessionToken: ada.session.token,
        email: 'bob@example.com',
        currentPassword: password,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyUsedError);
    expect((await context.identity.findById(ada.account.id))?.pendingEmail).toBe(newEmail);
    await verify(context, ada.session.token, context.latestCode());
  });

  it('replaces an abandoned sign-up holding the address, as a sign-up does', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    await context.signUp.execute({
      email: newEmail,
      password,
      firstName: 'Squatter',
      locale: 'en',
      clientIp: ip,
    });
    await context.startEmailChange.execute({
      sessionToken: ada.session.token,
      email: newEmail,
      currentPassword: password,
      clientIp: ip,
    });
    expect(await context.identity.findByEmail(newEmail)).toBeNull();
    await verify(context, ada.session.token, context.latestCode());
    expect((await context.identity.findByEmail(newEmail))?.id).toBe(ada.account.id);
  });

  it('refuses the verification when the address was taken meanwhile, and ends the change', async () => {
    const context = setup();
    const { ada } = await pending(context);
    const code = context.latestCode();
    await context.person(newEmail, 'Nina');

    await expect(verify(context, ada.session.token, code)).rejects.toBeInstanceOf(
      EmailAlreadyUsedError,
    );
    expect((await context.identity.findById(ada.account.id))?.toState()).toMatchObject({
      email: 'ada@example.com',
      pendingEmail: null,
    });
    await expect(verify(context, ada.session.token, code)).rejects.toBeInstanceOf(
      EmailChangeNotPendingError,
    );
    expect(context.notifier.sent).toEqual([]);
  });

  it('refuses when the address is taken in the very instant of the change', async () => {
    const context = setup();
    const { ada } = await pending(context);
    context.identity.takenAtVerification.add(newEmail);
    await expect(verify(context, ada.session.token, context.latestCode())).rejects.toBeInstanceOf(
      EmailAlreadyUsedError,
    );
    expect((await context.identity.findById(ada.account.id))?.pendingEmail).toBeNull();
  });

  it('locks the verification for 15 minutes after 3 wrong codes, and reports expired codes', async () => {
    const context = setup();
    const { ada } = await pending(context);
    const other = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    for (const remaining of [2, 1]) {
      const refused = await verify(context, ada.session.token, '000000').catch(
        (error: unknown) => error,
      );
      expect(refused).toBeInstanceOf(InvalidCodeError);
      expect((refused as InvalidCodeError).remainingAttempts).toBe(remaining);
    }
    const locked = await verify(context, ada.session.token, '000000').catch(
      (error: unknown) => error,
    );
    expect(locked).toBeInstanceOf(AttemptsLockedError);
    expect((locked as AttemptsLockedError).retryAfterSeconds).toBe(900);
    await expect(verify(context, ada.session.token, context.latestCode())).rejects.toBeInstanceOf(
      AttemptsLockedError,
    );
    // Nothing changed, nobody was signed out.
    expect((await context.identity.findById(ada.account.id))?.email).toBe('ada@example.com');
    expect(await context.identity.findSession(other.session.token)).not.toBeNull();

    context.advance(901);
    context.identity.expiredCodes.add(newEmail);
    await expect(verify(context, ada.session.token, context.latestCode())).rejects.toBeInstanceOf(
      CodeExpiredError,
    );
    expect((await context.identity.findById(ada.account.id))?.pendingEmail).toBe(newEmail);
  });

  it('limits the verifications of one visitor address', async () => {
    const context = setup();
    const { ada } = await pending(context);
    const rule = IDENTITY_RATE_LIMITS.emailChangeVerifyPerIp;
    context.rateLimiter.hits.set(`${rule.name}:${ip}`, rule.limit);
    await expect(verify(context, ada.session.token, context.latestCode())).rejects.toBeInstanceOf(
      RateLimitExceededError,
    );
  });

  it('sends a new code at most once a minute; the previous one no longer works', async () => {
    const context = setup();
    const { ada } = await pending(context);
    const first = context.latestCode();
    await expect(
      context.resendEmailChange.execute({
        sessionToken: ada.session.token,
        clientIp: '203.0.113.7',
      }),
    ).rejects.toBeInstanceOf(RateLimitExceededError);
    context.nextCode();
    expect(
      await context.resendEmailChange.execute({
        sessionToken: ada.session.token,
        clientIp: '203.0.113.7',
      }),
    ).toEqual({
      email: newEmail,
      retryAfterSeconds: 60,
    });
    const second = context.latestCode();
    expect(second).not.toBe(first);
    await expect(verify(context, ada.session.token, first)).rejects.toBeInstanceOf(
      InvalidCodeError,
    );
    await verify(context, ada.session.token, second);
  });

  it('resends nothing without a pending change, nor for an address taken meanwhile', async () => {
    const context = setup();
    const bob = await context.person('bob@example.com', 'Bob');
    await expect(
      context.resendEmailChange.execute({
        sessionToken: bob.session.token,
        clientIp: '203.0.113.7',
      }),
    ).rejects.toBeInstanceOf(EmailChangeNotPendingError);

    const { ada } = await pending(context);
    await context.person(newEmail, 'Nina');
    context.nextCode();
    await expect(
      context.resendEmailChange.execute({
        sessionToken: ada.session.token,
        clientIp: '203.0.113.7',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyUsedError);
    expect((await context.identity.findById(ada.account.id))?.pendingEmail).toBeNull();
    expect(context.identity.sentEmailChangeCodes).toHaveLength(1);
  });

  it('replaces the pending change by a new one: one pending change per account', async () => {
    const context = setup();
    const { ada } = await pending(context);
    const first = context.latestCode();
    const again = {
      sessionToken: ada.session.token,
      email: 'ada@other.example.com',
      currentPassword: password,
      clientIp: ip,
    };
    await expect(context.startEmailChange.execute(again)).rejects.toBeInstanceOf(
      RateLimitExceededError,
    );
    context.nextCode();
    await context.startEmailChange.execute(again);
    expect((await context.identity.findById(ada.account.id))?.pendingEmail).toBe(
      'ada@other.example.com',
    );
    await expect(verify(context, ada.session.token, first)).rejects.toBeInstanceOf(
      InvalidCodeError,
    );
    const changed = await verify(context, ada.session.token, context.latestCode());
    expect(changed.email).toBe('ada@other.example.com');
  });

  it('cancels the pending change, and succeeds when there is none', async () => {
    const context = setup();
    const { ada } = await pending(context);
    const code = context.latestCode();
    await context.cancelEmailChange.execute({ sessionToken: ada.session.token });
    await context.cancelEmailChange.execute({ sessionToken: ada.session.token });
    expect((await context.identity.findById(ada.account.id))?.toState()).toMatchObject({
      email: 'ada@example.com',
      pendingEmail: null,
    });
    await expect(verify(context, ada.session.token, code)).rejects.toBeInstanceOf(
      EmailChangeNotPendingError,
    );
    await expect(
      context.cancelEmailChange.execute({ sessionToken: 'unknown' }),
    ).rejects.toBeInstanceOf(SessionInvalidError);
  });

  it('acts on the session’s account only', async () => {
    const context = setup();
    const { ada } = await pending(context);
    const code = context.latestCode();
    const bob = await context.person('bob@example.com', 'Bob');
    await expect(verify(context, bob.session.token, code)).rejects.toBeInstanceOf(
      EmailChangeNotPendingError,
    );
    await context.cancelEmailChange.execute({ sessionToken: bob.session.token });
    expect((await context.identity.findById(ada.account.id))?.pendingEmail).toBe(newEmail);
    await verify(context, ada.session.token, code);
  });
});

describe('deleting the own account (#404)', () => {
  it('lets the other domains go with the person as actor, then deletes the account', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const other = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    const bob = await context.person('bob@example.com', 'Bob');

    await context.deleteMyAccount.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      clientIp: ip,
    });

    expect(context.references.released).toEqual([
      { accountId: ada.account.id, actorAccountId: ada.account.id },
    ]);
    expect(await context.identity.findById(ada.account.id)).toBeNull();
    expect(await context.identity.findSession(ada.session.token)).toBeNull();
    expect(await context.identity.findSession(other.session.token)).toBeNull();
    // Nobody else is touched, and the session is no longer one.
    expect(await context.identity.findById(bob.account.id)).not.toBeNull();
    expect(await context.identity.findSession(bob.session.token)).not.toBeNull();
    await expect(
      context.deleteMyAccount.execute({
        sessionToken: ada.session.token,
        currentPassword: password,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(SessionInvalidError);
  });

  it('refuses what blocks with the organizations to settle, and cascades nothing', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const organizations = [{ id: 'org_team', kind: 'TEAM', name: 'Team' }];
    context.references.blocks.set(ada.account.id, { blocker: 'OWNS_ORGANIZATIONS', organizations });
    const refused = await context.deleteMyAccount
      .execute({ sessionToken: ada.session.token, currentPassword: password, clientIp: ip })
      .catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(AccountDeletionBlockedError);
    expect(refused).toMatchObject({ blocker: 'OWNS_ORGANIZATIONS', organizations });
    expect(context.references.released).toEqual([]);
    expect(await context.identity.findById(ada.account.id)).not.toBeNull();
    expect(await context.identity.findSession(ada.session.token)).not.toBeNull();
  });

  it('needs the current password, before saying what blocks, and locks like the other checks', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    context.references.blocks.set(ada.account.id, {
      blocker: 'OWNS_ORGANIZATIONS',
      organizations: [],
    });
    const attempt = (currentPassword: string) =>
      context.deleteMyAccount.execute({
        sessionToken: ada.session.token,
        currentPassword,
        clientIp: ip,
      });
    for (const remaining of [4, 3, 2, 1]) {
      const refused = await attempt('wrong-password').catch((error: unknown) => error);
      expect(refused).toBeInstanceOf(InvalidCurrentPasswordError);
      expect((refused as InvalidCurrentPasswordError).remainingAttempts).toBe(remaining);
    }
    await expect(attempt('wrong-password')).rejects.toBeInstanceOf(AttemptsLockedError);
    await expect(attempt(password)).rejects.toBeInstanceOf(AttemptsLockedError);
    context.advance(61);
    await expect(attempt(password)).rejects.toBeInstanceOf(AccountDeletionBlockedError);
    expect(await context.identity.findById(ada.account.id)).not.toBeNull();
  });

  it('refuses an account without a password, and forgets a pending email change', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    await context.startEmailChange.execute({
      sessionToken: ada.session.token,
      email: 'ada@new.example.com',
      currentPassword: password,
      clientIp: ip,
    });
    const input = { sessionToken: ada.session.token, currentPassword: password, clientIp: ip };
    const stored = context.identity.passwords.get(ada.account.id) ?? '';
    context.identity.passwords.delete(ada.account.id);
    await expect(context.deleteMyAccount.execute(input)).rejects.toBeInstanceOf(
      PasswordNotSetError,
    );
    context.identity.passwords.set(ada.account.id, stored);
    await context.deleteMyAccount.execute(input);
    expect(context.identity.emailChangeCodes.size).toBe(0);
  });
});
