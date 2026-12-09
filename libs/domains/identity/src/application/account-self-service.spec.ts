import { RateLimitExceededError } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import {
  AttemptsLockedError,
  InvalidCurrentPasswordError,
  PasswordNotSetError,
  SessionInvalidError,
} from '../domain/errors.js';
import { ChangeMyPassword } from './change-my-password.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import { ResolveSignUpAccess } from './resolve-sign-up-access.js';
import { SignIn } from './sign-in.js';
import { SignUp } from './sign-up.js';
import {
  CountingRateLimiter,
  InMemoryAttemptCounters,
  InMemoryIdentity,
  InMemoryIdentityNotifier,
  InMemoryIdentitySettings,
  InMemorySignUpInvitations,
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
  const signUp = new SignUp(
    identity,
    identity,
    new ResolveSignUpAccess(new InMemoryIdentitySettings(), new InMemorySignUpInvitations()),
    rateLimiter,
  );
  const verify = new VerifySignUpCode(identity, identity, counters, rateLimiter, clock);
  const signIn = new SignIn(identity, identity, counters, rateLimiter, clock);
  return {
    identity,
    counters,
    rateLimiter,
    notifier,
    signIn,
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
