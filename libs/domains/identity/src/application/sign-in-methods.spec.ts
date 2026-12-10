import type { SecretCipher } from '@pilo/encryption';
import { RateLimitExceededError } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import {
  AttemptsLockedError,
  CurrentPasswordRequiredError,
  InvalidCurrentPasswordError,
  LastSignInMethodError,
  OAuthDeniedError,
  OAuthEmailMissingError,
  OAuthFailedError,
  OAuthProviderNotConfiguredError,
  OAuthStateInvalidError,
  ProviderIdentityInUseError,
  SessionInvalidError,
  SignInMethodAlreadyLinkedError,
  SignInMethodNotLinkedError,
} from '../domain/errors.js';
import { ChangeMyPassword } from './change-my-password.js';
import { CompleteOAuth } from './complete-oauth.js';
import { CompletePasswordReset } from './complete-password-reset.js';
import { CompleteProviderLink } from './complete-provider-link.js';
import { ConfigureOAuthProvider } from './configure-oauth-provider.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import { ListSignInMethods } from './list-sign-in-methods.js';
import { RequestPasswordReset } from './request-password-reset.js';
import { ResolveSignUpAccess } from './resolve-sign-up-access.js';
import { SignIn } from './sign-in.js';
import { SignUp } from './sign-up.js';
import { StartOAuth } from './start-oauth.js';
import { StartProviderLink } from './start-provider-link.js';
import {
  CountingRateLimiter,
  InMemoryAttemptCounters,
  InMemoryIdentity,
  InMemoryIdentityNotifier,
  InMemoryIdentitySettings,
  InMemoryOAuthProviders,
  InMemorySignUpInvitations,
  secondStepOf,
} from './testing.js';
import { UnlinkProvider } from './unlink-provider.js';
import { VerifySignUpCode } from './verify-sign-up-code.js';

const ip = '203.0.113.7';
const password = 'correct-horse';
const cipher: SecretCipher = {
  encrypt: (plaintext) => `enc(${plaintext})`,
  decrypt: (ciphertext) => ciphertext.slice(4, -1),
};

async function setup() {
  let now = new Date('2026-12-10T10:00:00Z');
  const clock = () => now;
  const identity = new InMemoryIdentity(clock);
  const counters = new InMemoryAttemptCounters();
  const rateLimiter = new CountingRateLimiter();
  const notifier = new InMemoryIdentityNotifier();
  const providers = new InMemoryOAuthProviders();
  const settings = new InMemoryIdentitySettings();
  const configure = new ConfigureOAuthProvider(
    providers,
    cipher,
    { allows: async () => true },
    clock,
  );
  const configureProvider = (id: string, enabled = true) =>
    configure.execute({
      provider: id,
      type: id as 'github',
      options: {},
      clientId: `${id}-client`,
      clientSecret: `${id}-secret`,
      redirectUri: 'https://app.example.com/auth/callback',
      enabled,
    });
  await configureProvider('github');
  await configureProvider('google');
  const signUp = new SignUp(
    identity,
    identity,
    new ResolveSignUpAccess(settings, new InMemorySignUpInvitations()),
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
  const startOAuth = new StartOAuth(identity, providers, rateLimiter);
  const completeOAuth = new CompleteOAuth(
    identity,
    identity,
    providers,
    rateLimiter,
    secondStepOf(identity, clock),
  );
  const start = new StartProviderLink(identity, identity, providers, counters, rateLimiter, clock);
  const complete = new CompleteProviderLink(identity, identity, providers, rateLimiter);
  return {
    identity,
    counters,
    rateLimiter,
    notifier,
    providers,
    configureProvider,
    start,
    complete,
    completeOAuth,
    list: new ListSignInMethods(identity, identity),
    unlink: new UnlinkProvider(
      identity,
      identity,
      providers,
      counters,
      rateLimiter,
      notifier,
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
    changePassword: new ChangeMyPassword(
      identity,
      identity,
      counters,
      rateLimiter,
      notifier,
      clock,
    ),
    requestReset: new RequestPasswordReset(identity, identity, settings, rateLimiter),
    completeReset: new CompletePasswordReset(
      identity,
      identity,
      counters,
      rateLimiter,
      secondStepOf(identity, clock),
      clock,
    ),
    advance: (seconds: number) => {
      now = new Date(now.getTime() + seconds * 1000);
    },
    // A verified account with a password and a session.
    person: async (email: string) => {
      await signUp.execute({ email, password, firstName: 'Ada', locale: 'fr', clientIp: ip });
      return verify.execute({ email, code: identity.sentCodes.at(-1) ?? '', clientIp: ip });
    },
    // An account created by a sign-in with a provider: no password.
    providerPerson: async (provider: string) => {
      const started = await startOAuth.execute({ provider, clientIp: ip });
      return completeOAuth.execute({ provider, state: started.state, code: 'code', clientIp: ip });
    },
    // Starts and completes a link with the same session.
    link: async (sessionToken: string, provider: string, currentPassword?: string) => {
      const started = await start.execute({
        sessionToken,
        provider,
        currentPassword,
        clientIp: ip,
      });
      return complete.execute({
        sessionToken,
        provider,
        state: started.state,
        code: 'code',
        clientIp: ip,
      });
    },
  };
}

describe('listing the own sign-in methods (#424)', () => {
  it('tells a password from the linked providers, each with its address and date', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    expect(await context.list.execute({ sessionToken: ada.session.token })).toEqual({
      password: true,
      providers: [],
    });
    await context.link(ada.session.token, 'github', password);
    expect(await context.list.execute({ sessionToken: ada.session.token })).toEqual({
      password: true,
      providers: [
        {
          provider: 'github',
          email: 'ada@provider.example.com',
          linkedAt: new Date('2026-12-10T10:00:00Z'),
        },
      ],
    });

    const grace = await context.providerPerson('google');
    expect(await context.list.execute({ sessionToken: grace.session.token })).toMatchObject({
      password: false,
      providers: [{ provider: 'google', email: 'google-user@example.com' }],
    });
  });

  it('needs a valid session', async () => {
    const context = await setup();
    await expect(context.list.execute({ sessionToken: 'unknown' })).rejects.toThrow(
      SessionInvalidError,
    );
  });
});

describe('starting the link of a provider (#424)', () => {
  it('asks an account with a password for it, and counts the wrong ones like its other checks', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    const start = (currentPassword?: string) =>
      context.start.execute({
        sessionToken: ada.session.token,
        provider: 'github',
        currentPassword,
        clientIp: ip,
      });

    // A session alone is not enough, and a missing password is not a wrong one.
    await expect(start()).rejects.toThrow(CurrentPasswordRequiredError);
    expect(context.counters.rows.size).toBe(0);
    expect(context.identity.linkStates.size).toBe(0);

    await expect(start('wrong')).rejects.toMatchObject({
      name: 'InvalidCurrentPasswordError',
      remainingAttempts: 4,
    });
    // The same counter as the password change: its wrong passwords count here too.
    await expect(
      context.changePassword.execute({
        sessionToken: ada.session.token,
        currentPassword: 'wrong',
        newPassword: 'brand-new-password',
        clientIp: ip,
      }),
    ).rejects.toMatchObject({ remainingAttempts: 3 });
    await expect(start('wrong')).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
    await expect(start('wrong')).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
    await expect(start('wrong')).rejects.toBeInstanceOf(AttemptsLockedError);
    // Locked: the right password is refused as well, and nothing was started.
    await expect(start(password)).rejects.toBeInstanceOf(AttemptsLockedError);
    expect(context.identity.linkStates.size).toBe(0);

    context.advance(61);
    const started = await start(password);
    expect(started).toEqual({
      url: `https://github.example.com/authorize?state=${started.state}`,
      state: started.state,
    });
    expect(context.identity.linkStates.get(started.state)).toMatchObject({
      accountId: ada.account.id,
      provider: 'github',
    });
  });

  it('asks an account without a password for none', async () => {
    const context = await setup();
    const grace = await context.providerPerson('google');
    const started = await context.start.execute({
      sessionToken: grace.session.token,
      provider: 'github',
      clientIp: ip,
    });
    expect(context.identity.linkStates.has(started.state)).toBe(true);
    expect(context.counters.rows.size).toBe(0);
  });

  it('refuses a provider that is not enabled, and one the account already signs in with', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    const start = (provider: string) =>
      context.start.execute({
        sessionToken: ada.session.token,
        provider,
        currentPassword: password,
        clientIp: ip,
      });
    await expect(start('gitlab')).rejects.toThrow(OAuthProviderNotConfiguredError);
    await context.configureProvider('google', false);
    await expect(start('google')).rejects.toThrow(OAuthProviderNotConfiguredError);

    await context.link(ada.session.token, 'github', password);
    await expect(start('github')).rejects.toThrow(SignInMethodAlreadyLinkedError);
    expect(context.identity.linkStates.size).toBe(0);
  });

  it('is counted per visitor address, with or without a password to check', async () => {
    const context = await setup();
    const grace = await context.providerPerson('google');
    const { limit } = IDENTITY_RATE_LIMITS.currentPasswordPerIp;
    for (let attempt = 0; attempt < limit; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await context.start.execute({
        sessionToken: grace.session.token,
        provider: 'github',
        clientIp: ip,
      });
    }
    await expect(
      context.start.execute({
        sessionToken: grace.session.token,
        provider: 'github',
        clientIp: ip,
      }),
    ).rejects.toThrow(RateLimitExceededError);
  });

  it('needs a valid session', async () => {
    const context = await setup();
    await expect(
      context.start.execute({ sessionToken: 'unknown', provider: 'github', clientIp: ip }),
    ).rejects.toThrow(SessionInvalidError);
  });
});

describe('completing the link of a provider (#424)', () => {
  it('links the provider and answers the sign-in methods, the account unchanged', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    const sessions = context.identity.sessions.size;
    const methods = await context.link(ada.session.token, 'github', password);
    expect(methods).toMatchObject({
      password: true,
      providers: [{ provider: 'github', email: 'ada@provider.example.com' }],
    });
    // Another address at the provider: the account keeps its own, and nobody was signed in.
    expect((await context.identity.findById(ada.account.id))?.email).toBe('ada@example.com');
    expect(context.identity.sessions.size).toBe(sessions);
    expect(context.identity.accounts.size).toBe(1);
  });

  it('is completed only by the session and the account that started it, and only once', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    const bob = await context.person('bob@example.com');
    const elsewhere = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    const started = await context.start.execute({
      sessionToken: ada.session.token,
      provider: 'github',
      currentPassword: password,
      clientIp: ip,
    });
    const complete = (sessionToken: string) =>
      context.complete.execute({
        sessionToken,
        provider: 'github',
        state: started.state,
        code: 'code',
        clientIp: ip,
      });

    // Another account, then another session of the same account: refused, nothing linked.
    await expect(complete(bob.session.token)).rejects.toThrow(OAuthStateInvalidError);
    await expect(complete(elsewhere.session.token)).rejects.toThrow(OAuthStateInvalidError);
    expect(context.identity.identities.size).toBe(0);
    // A plain sign-in never completes it either.
    await expect(
      context.completeOAuth.execute({
        provider: 'github',
        state: started.state,
        code: 'code',
        clientIp: ip,
      }),
    ).rejects.toThrow(OAuthStateInvalidError);
    expect(context.identity.accounts.size).toBe(2);

    // Its owner still completes it, once.
    await complete(ada.session.token);
    await expect(complete(ada.session.token)).rejects.toThrow(OAuthStateInvalidError);
    expect(context.identity.identities.get(ada.account.id)).toHaveLength(1);
    expect(context.identity.identities.has(bob.account.id)).toBe(false);
  });

  it('never completes the state of a sign-in, nor an unknown one', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    for (const state of ['state_1', 'unknown_state']) {
      await expect(
        context.complete.execute({
          sessionToken: ada.session.token,
          provider: 'github',
          state,
          code: 'code',
          clientIp: ip,
        }),
      ).rejects.toThrow(OAuthStateInvalidError);
    }
    expect(context.identity.identities.size).toBe(0);
  });

  it('reports each refusal of the provider’s answer with its own error', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    const attempt = async (error?: string) => {
      const started = await context.start.execute({
        sessionToken: ada.session.token,
        provider: 'github',
        currentPassword: password,
        clientIp: ip,
      });
      return context.complete.execute({
        sessionToken: ada.session.token,
        provider: 'github',
        state: started.state,
        ...(error ? { error } : { code: 'code' }),
        clientIp: ip,
      });
    };
    await expect(attempt('access_denied')).rejects.toThrow(OAuthDeniedError);
    context.identity.linkOutcome = 'identity-in-use';
    await expect(attempt()).rejects.toThrow(ProviderIdentityInUseError);
    context.identity.linkOutcome = 'email-missing';
    await expect(attempt()).rejects.toThrow(OAuthEmailMissingError);
    context.identity.linkOutcome = 'already-linked';
    await expect(attempt()).rejects.toThrow(SignInMethodAlreadyLinkedError);
    context.identity.linkOutcome = 'failed';
    await expect(attempt()).rejects.toMatchObject({
      name: OAuthFailedError.name,
      reason: 'invalid_code',
    });
    expect(context.identity.identities.size).toBe(0);
  });

  it('refuses a provider disabled meanwhile, an invalid session, and is counted per visitor', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    const started = await context.start.execute({
      sessionToken: ada.session.token,
      provider: 'github',
      currentPassword: password,
      clientIp: ip,
    });
    const body = { provider: 'github', state: started.state, code: 'code', clientIp: ip };
    await expect(context.complete.execute({ ...body, sessionToken: 'unknown' })).rejects.toThrow(
      SessionInvalidError,
    );
    await context.configureProvider('github', false);
    await expect(
      context.complete.execute({ ...body, sessionToken: ada.session.token }),
    ).rejects.toThrow(OAuthProviderNotConfiguredError);
    for (let hit = 1; hit < IDENTITY_RATE_LIMITS.oauthCallbackPerIp.limit; hit += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await context.complete
        .execute({ ...body, sessionToken: ada.session.token })
        .catch(() => undefined);
    }
    await expect(
      context.complete.execute({ ...body, sessionToken: ada.session.token }),
    ).rejects.toThrow(RateLimitExceededError);
  });
});

describe('unlinking a provider (#424)', () => {
  it('removes it, ends the other sessions, keeps the one used and tells the address', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    await context.link(ada.session.token, 'github', password);
    const other = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    const unlink = (currentPassword?: string) =>
      context.unlink.execute({
        sessionToken: ada.session.token,
        provider: 'github',
        currentPassword,
        clientIp: ip,
      });

    // The password is asked as to link, on the same counter.
    await expect(unlink()).rejects.toThrow(CurrentPasswordRequiredError);
    await expect(unlink('wrong')).rejects.toMatchObject({ remainingAttempts: 4 });
    expect(context.identity.identities.get(ada.account.id)).toHaveLength(1);

    await unlink(password);
    expect(await context.list.execute({ sessionToken: ada.session.token })).toEqual({
      password: true,
      providers: [],
    });
    expect(await context.identity.findSession(other.session.token)).toBeNull();
    expect(context.notifier.sent).toEqual([
      {
        type: 'sign-in-method-unlinked',
        email: 'ada@example.com',
        firstName: 'Ada',
        locale: 'fr',
        providerName: 'github',
      },
    ]);
    await expect(unlink(password)).rejects.toThrow(SignInMethodNotLinkedError);
  });

  it('never removes the only way to sign in', async () => {
    const context = await setup();
    const grace = await context.providerPerson('google');
    const unlink = (provider: string) =>
      context.unlink.execute({ sessionToken: grace.session.token, provider, clientIp: ip });

    await expect(unlink('google')).rejects.toThrow(LastSignInMethodError);
    await expect(unlink('github')).rejects.toThrow(SignInMethodNotLinkedError);
    expect(context.notifier.sent).toEqual([]);

    // With a second provider, one of the two goes; the last one stays.
    await context.link(grace.session.token, 'github');
    await unlink('google');
    await expect(unlink('github')).rejects.toThrow(LastSignInMethodError);
    expect(await context.list.execute({ sessionToken: grace.session.token })).toMatchObject({
      password: false,
      providers: [{ provider: 'github' }],
    });
  });

  it('lets an account that set a password by a reset unlink its provider', async () => {
    const context = await setup();
    const grace = await context.providerPerson('google');
    await context.requestReset.execute({ email: 'google-user@example.com', clientIp: ip });
    const reset = await context.completeReset.execute({
      token: context.identity.sentResetTokens.at(-1) ?? '',
      newPassword: 'first-password-ever',
      clientIp: ip,
    });
    expect(await context.identity.findSession(grace.session.token)).toBeNull();
    expect(await context.list.execute({ sessionToken: reset.session.token })).toMatchObject({
      password: true,
      providers: [{ provider: 'google' }],
    });

    // It has a password now: unlinking asks for it, and it is no longer the last way in.
    const unlink = (currentPassword?: string) =>
      context.unlink.execute({
        sessionToken: reset.session.token,
        provider: 'google',
        currentPassword,
        clientIp: ip,
      });
    await expect(unlink()).rejects.toThrow(CurrentPasswordRequiredError);
    await unlink('first-password-ever');
    expect(await context.list.execute({ sessionToken: reset.session.token })).toEqual({
      password: true,
      providers: [],
    });
  });

  it('names a provider the instance no longer configures by its id, and needs a valid session', async () => {
    const context = await setup();
    const ada = await context.person('ada@example.com');
    await context.link(ada.session.token, 'github', password);
    await context.providers.delete('github');
    await context.unlink.execute({
      sessionToken: ada.session.token,
      provider: 'github',
      currentPassword: password,
      clientIp: ip,
    });
    expect(context.notifier.sent.at(-1)).toMatchObject({ providerName: 'github' });
    await expect(
      context.unlink.execute({ sessionToken: 'unknown', provider: 'github', clientIp: ip }),
    ).rejects.toThrow(SessionInvalidError);
  });
});
