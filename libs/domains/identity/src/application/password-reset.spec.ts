import { RateLimitExceededError } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import { AttemptCounter } from '../domain/attempt-counter.js';
import { PasswordResetNotConfiguredError, ResetTokenInvalidError } from '../domain/errors.js';
import { ATTEMPT_POLICIES } from '../domain/identity.constants.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import { ChangeMyPassword } from './change-my-password.js';
import { CompletePasswordReset } from './complete-password-reset.js';
import { InspectPasswordReset } from './inspect-password-reset.js';
import { RequestPasswordReset } from './request-password-reset.js';
import {
  CountingRateLimiter,
  InMemoryAttemptCounters,
  InMemoryIdentity,
  InMemoryIdentityNotifier,
  InMemoryIdentitySettings,
  secondStepOf,
} from './testing.js';

const ip = '203.0.113.7';

async function setup(template: string | null = 'https://app.example.com/reset?token={token}') {
  let now = new Date('2026-10-01T10:00:00Z');
  const clock = () => now;
  const identity = new InMemoryIdentity(clock);
  const counters = new InMemoryAttemptCounters();
  const rateLimiter = new CountingRateLimiter();
  await identity.createUnverifiedAccount({
    email: 'ada@example.com',
    password: 'old-password',
    firstName: 'Ada',
    locale: 'fr',
    access: 'GRANTED',
  });
  await identity.verifyEmailCode('ada@example.com', identity.sentCodes.at(-1) ?? '');
  return {
    identity,
    counters,
    // Lets the next link of an address be sent now (one per minute otherwise).
    nextLink: () => rateLimiter.forget(IDENTITY_RATE_LIMITS.passwordResetPerEmail.name),
    changePassword: new ChangeMyPassword(
      identity,
      identity,
      counters,
      rateLimiter,
      new InMemoryIdentityNotifier(),
      clock,
    ),
    advance: (seconds: number) => {
      now = new Date(now.getTime() + seconds * 1000);
    },
    request: new RequestPasswordReset(
      identity,
      identity,
      new InMemoryIdentitySettings(template),
      rateLimiter,
    ),
    inspect: new InspectPasswordReset(identity, identity, rateLimiter, clock),
    complete: new CompletePasswordReset(
      identity,
      identity,
      counters,
      rateLimiter,
      secondStepOf(identity, clock),
      clock,
    ),
  };
}

describe('password reset', () => {
  it('emails a link, inspects it, then sets the password and signs out every other session', async () => {
    const context = await setup();
    const oldSession = await context.identity.signInWithPassword('ada@example.com', 'old-password');
    await context.request.execute({ email: 'Ada@Example.com', clientIp: ip });
    const token = context.identity.sentResetTokens.at(-1) ?? '';

    expect(await context.inspect.execute({ token, clientIp: ip })).toMatchObject({
      email: 'ada@example.com',
    });

    const signedIn = await context.complete.execute({
      token,
      newPassword: 'new-password',
      clientIp: ip,
    });
    expect(signedIn.account.email).toBe('ada@example.com');
    if (oldSession.status === 'signed-in') {
      expect(await context.identity.findSession(oldSession.session.token)).toBeNull();
    }
    expect(await context.identity.findSession(signedIn.session.token)).not.toBeNull();
    expect(
      (await context.identity.signInWithPassword('ada@example.com', 'old-password')).status,
    ).toBe('invalid');
    // The link works once.
    await expect(context.inspect.execute({ token, clientIp: ip })).rejects.toThrow(
      ResetTokenInvalidError,
    );
  });

  it('spends every other link when one resets the password (#497)', async () => {
    const context = await setup();
    await context.request.execute({ email: 'ada@example.com', clientIp: ip });
    const first = context.identity.sentResetTokens.at(-1) ?? '';
    context.nextLink();
    await context.request.execute({ email: 'ada@example.com', clientIp: ip });
    const second = context.identity.sentResetTokens.at(-1) ?? '';
    expect(second).not.toBe(first);

    await context.complete.execute({ token: second, newPassword: 'new-password', clientIp: ip });
    await expect(context.inspect.execute({ token: first, clientIp: ip })).rejects.toThrow(
      ResetTokenInvalidError,
    );
  });

  it('spends the links sent before the person changed their password (#497)', async () => {
    const context = await setup();
    const signedIn = await context.identity.signInWithPassword('ada@example.com', 'old-password');
    await context.request.execute({ email: 'ada@example.com', clientIp: ip });
    const token = context.identity.sentResetTokens.at(-1) ?? '';
    // Positive control: the link works until the change.
    await expect(context.inspect.execute({ token, clientIp: ip })).resolves.toBeDefined();
    if (signedIn.status !== 'signed-in') {
      throw new Error('expected a session');
    }
    await context.changePassword.execute({
      sessionToken: signedIn.session.token,
      currentPassword: 'old-password',
      newPassword: 'changed-password',
      clientIp: ip,
    });
    await expect(
      context.complete.execute({ token, newPassword: 'attacker-password', clientIp: ip }),
    ).rejects.toThrow(ResetTokenInvalidError);
  });

  it('answers the same way for unknown addresses, at most once a minute', async () => {
    const context = await setup();
    await context.request.execute({ email: 'nobody@example.com', clientIp: ip });
    expect(context.identity.sentResetTokens).toHaveLength(0);
    await expect(
      context.request.execute({ email: 'nobody@example.com', clientIp: ip }),
    ).rejects.toThrow(RateLimitExceededError);
  });

  it('rejects expired links', async () => {
    const context = await setup();
    await context.request.execute({ email: 'ada@example.com', clientIp: ip });
    const token = context.identity.sentResetTokens.at(-1) ?? '';
    context.advance(3600);
    await expect(context.inspect.execute({ token, clientIp: ip })).rejects.toThrow(
      ResetTokenInvalidError,
    );
    await expect(
      context.complete.execute({ token, newPassword: 'new-password', clientIp: ip }),
    ).rejects.toThrow(ResetTokenInvalidError);
  });

  it('clears the sign-in lockout', async () => {
    const context = await setup();
    const counter = AttemptCounter.start('sign-in', 'ada@example.com');
    for (let index = 0; index < 5; index += 1) {
      counter.recordFailure(ATTEMPT_POLICIES.signIn, new Date('2026-10-01T10:00:00Z'));
    }
    await context.counters.save(counter);
    await context.request.execute({ email: 'ada@example.com', clientIp: ip });
    await context.complete.execute({
      token: context.identity.sentResetTokens.at(-1) ?? '',
      newPassword: 'new-password',
      clientIp: ip,
    });
    expect((await context.counters.find('sign-in', 'ada@example.com'))?.toState().failures).toBe(0);
  });

  it('requires the instance link template', async () => {
    const context = await setup(null);
    await expect(
      context.request.execute({ email: 'ada@example.com', clientIp: ip }),
    ).rejects.toThrow(PasswordResetNotConfiguredError);
  });
});
