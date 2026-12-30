import { RateLimitExceededError } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import {
  AccountNotFoundError,
  AccountSuspendedError,
  AttemptsLockedError,
  CurrentPasswordRequiredError,
  InvalidCodeError,
  InvalidCurrentPasswordError,
  ReauthenticationRequiredError,
  SessionInvalidError,
  TwoFactorAlreadyEnabledError,
  TwoFactorNotEnabledError,
  TwoFactorRequiredError,
  TwoFactorSetupNotStartedError,
  TwoFactorTokenInvalidError,
} from '../domain/errors.js';
import { CompleteOAuth } from './complete-oauth.js';
import { CompletePasswordReset } from './complete-password-reset.js';
import { CompleteTwoFactor } from './complete-two-factor.js';
import { DisableTwoFactor } from './disable-two-factor.js';
import { EnableTwoFactor } from './enable-two-factor.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import { ManageAccount } from './manage-account.js';
import { RegenerateRecoveryCodes } from './regenerate-recovery-codes.js';
import { RequestPasswordReset } from './request-password-reset.js';
import { ResolveSignUpAccess } from './resolve-sign-up-access.js';
import { SecondFactor } from './second-factor.js';
import { SecondStep } from './second-step.js';
import { SignIn } from './sign-in.js';
import { SignUp } from './sign-up.js';
import { StartTwoFactorSetup } from './start-two-factor-setup.js';
import {
  CountingRateLimiter,
  FakeSecretCipher,
  FakeTwoFactorCodes,
  InMemoryApplicationNaming,
  InMemoryAttemptCounters,
  InMemoryIdentity,
  InMemoryIdentityNotifier,
  InMemoryIdentitySettings,
  InMemoryOAuthProviders,
  InMemorySignUpInvitations,
  InMemoryTwoFactorChallenges,
  InMemoryTwoFactors,
} from './testing.js';
import { TurnOffAccountTwoFactor } from './turn-off-account-two-factor.js';
import { VerifySignUpCode } from './verify-sign-up-code.js';
import { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';

const ip = '203.0.113.7';
const password = 'correct-horse';

// The refusal of a sign-in that needs its second step, with its pending token.
async function refused(attempt: Promise<unknown>): Promise<TwoFactorRequiredError> {
  const error = await attempt.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof TwoFactorRequiredError)) {
    throw new Error(`expected TwoFactorRequiredError, got ${String(error)}`);
  }
  return error;
}

function setup() {
  let now = new Date('2026-12-10T10:00:00Z');
  const clock = () => now;
  const identity = new InMemoryIdentity(clock);
  const counters = new InMemoryAttemptCounters();
  const rateLimiter = new CountingRateLimiter();
  const notifier = new InMemoryIdentityNotifier();
  const twoFactors = new InMemoryTwoFactors(identity);
  const challenges = new InMemoryTwoFactorChallenges();
  const codes = new FakeTwoFactorCodes();
  const cipher = new FakeSecretCipher();
  const naming = new InMemoryApplicationNaming();
  const settings = new InMemoryIdentitySettings();
  const providers = new InMemoryOAuthProviders();
  const secondStep = new SecondStep(identity, challenges, codes, clock);
  const secondFactor = new SecondFactor(twoFactors, codes, cipher, counters, clock);
  const signUp = new SignUp(
    identity,
    identity,
    new ResolveSignUpAccess(settings, new InMemorySignUpInvitations()),
    rateLimiter,
  );
  const verify = new VerifySignUpCode(identity, identity, counters, rateLimiter, secondStep, clock);
  const signIn = new SignIn(identity, identity, counters, rateLimiter, secondStep, clock);
  const startSetup = new StartTwoFactorSetup(
    identity,
    identity,
    counters,
    rateLimiter,
    twoFactors,
    codes,
    cipher,
    naming,
    clock,
  );
  const enable = new EnableTwoFactor(
    identity,
    identity,
    rateLimiter,
    twoFactors,
    codes,
    secondFactor,
    notifier,
    clock,
  );
  const complete = new CompleteTwoFactor(
    identity,
    identity,
    rateLimiter,
    twoFactors,
    challenges,
    codes,
    secondFactor,
    clock,
  );
  const context = {
    identity,
    counters,
    rateLimiter,
    notifier,
    twoFactors,
    challenges,
    naming,
    providers,
    signIn,
    startSetup,
    enable,
    complete,
    refused,
    regenerate: new RegenerateRecoveryCodes(
      identity,
      identity,
      counters,
      rateLimiter,
      twoFactors,
      codes,
      clock,
    ),
    disable: new DisableTwoFactor(
      identity,
      identity,
      counters,
      rateLimiter,
      twoFactors,
      secondFactor,
      secondStep,
      notifier,
      clock,
    ),
    turnOff: new TurnOffAccountTwoFactor(identity, twoFactors, secondStep, notifier, identity),
    manage: new ManageAccount(identity, identity, clock),
    requestReset: new RequestPasswordReset(identity, identity, settings, rateLimiter),
    completeReset: new CompletePasswordReset(
      identity,
      identity,
      counters,
      rateLimiter,
      secondStep,
      clock,
    ),
    completeOAuth: new CompleteOAuth(identity, identity, providers, rateLimiter, secondStep),
    advance: (seconds: number) => {
      now = new Date(now.getTime() + seconds * 1000);
    },
    // The code the person's authenticator application shows now (or one step away).
    code: (secret: string, drift = 0) => FakeTwoFactorCodes.codeAt(secret, now, drift),
    // A code that is none of the three accepted now.
    wrongCode: (secret: string) => {
      const accepted = new Set(
        [-1, 0, 1].map((drift) => FakeTwoFactorCodes.codeAt(secret, now, drift)),
      );
      return ['000000', '000001', '000002', '000003'].find((code) => !accepted.has(code))!;
    },
    // A verified account with a session.
    person: async (email: string, firstName = 'Ada') => {
      await signUp.execute({ email, password, firstName, locale: 'fr', clientIp: ip });
      const code = identity.sentCodes.at(-1) ?? '';
      return verify.execute({ email, code, clientIp: ip });
    },
    // A person with two-factor authentication on: their session, secret and recovery codes.
    enrolled: async (email: string, firstName = 'Ada') => {
      const signedIn = await context.person(email, firstName);
      const { secret } = await startSetup.execute({
        sessionToken: signedIn.session.token,
        currentPassword: password,
        clientIp: ip,
      });
      const recoveryCodes = await enable.execute({
        sessionToken: signedIn.session.token,
        code: context.code(secret),
        clientIp: ip,
      });
      // The step of the code just used is spent: the next codes belong to later steps.
      context.advance(30);
      return { ...signedIn, secret, recoveryCodes };
    },
    firstStep: (email: string) => refused(signIn.execute({ email, password, clientIp: ip })),
    // A person who signs in with GitHub only: no password (#32).
    viaProvider: async () => {
      if (!(await providers.find('github'))) {
        await providers.save(
          OAuthProviderSettings.configure({
            provider: 'github',
            type: 'github',
            clientId: 'id',
            encryptedClientSecret: 'enc(s)',
            encryptedPrivateKey: null,
            redirectUri: 'https://app.example.com/auth/callback',
            enabled: true,
            options: {},
            now: new Date(),
          }),
        );
      }
      return context.completeOAuth.execute({
        provider: 'github',
        state: 'state_1',
        code: 'c',
        clientIp: ip,
      });
    },
  };
  return context;
}

describe('turning two-factor authentication on (#432)', () => {
  it('gives a secret and its otpauth URL for the password, and protects nothing yet', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');

    const started = await context.startSetup.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      clientIp: ip,
    });
    expect(started).toEqual({
      secret: 'SECRET1',
      otpauthUrl: 'otpauth://totp/Acme:ada@example.com?secret=SECRET1',
    });
    // Stored encrypted, pending.
    expect(context.twoFactors.rows.get(ada.account.id)).toMatchObject({
      encryptedSecret: 'enc(SECRET1)',
      enabledAt: null,
      recoveryCodeHashes: [],
    });
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(false);
    // A sign-in still opens a session with the password alone.
    const again = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    expect(again.session.token).toEqual(expect.any(String));
    expect(context.notifier.sent).toEqual([]);
  });

  it('replaces the pending secret when asked again', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const input = { sessionToken: ada.session.token, currentPassword: password, clientIp: ip };
    const first = await context.startSetup.execute(input);
    const second = await context.startSetup.execute(input);
    expect(second.secret).not.toBe(first.secret);

    // The first secret's code no longer turns anything on.
    await expect(
      context.enable.execute({
        sessionToken: ada.session.token,
        code: context.code(first.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(InvalidCodeError);
    await context.enable.execute({
      sessionToken: ada.session.token,
      code: context.code(second.secret),
      clientIp: ip,
    });
  });

  it('needs the current password, on the count of the other account routes', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const wrong = { sessionToken: ada.session.token, currentPassword: 'nope', clientIp: ip };
    for (const remaining of [4, 3, 2, 1]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(context.startSetup.execute(wrong)).rejects.toMatchObject({
        name: 'InvalidCurrentPasswordError',
        remainingAttempts: remaining,
      });
    }
    await expect(context.startSetup.execute(wrong)).rejects.toBeInstanceOf(AttemptsLockedError);
    await expect(
      context.startSetup.execute({ ...wrong, currentPassword: password }),
    ).rejects.toBeInstanceOf(AttemptsLockedError);
    expect(context.twoFactors.rows.size).toBe(0);
    await expect(
      context.startSetup.execute({ ...wrong, sessionToken: 'unknown' }),
    ).rejects.toBeInstanceOf(SessionInvalidError);
  });

  it('turns it on with a first code: recovery codes once, other sessions ended, address told', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const other = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    const { secret } = await context.startSetup.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      clientIp: ip,
    });

    const recoveryCodes = await context.enable.execute({
      sessionToken: ada.session.token,
      code: context.code(secret),
      clientIp: ip,
    });

    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    const stored = context.twoFactors.rows.get(ada.account.id);
    expect(stored?.enabledAt).toEqual(new Date('2026-12-10T10:00:00Z'));
    // Only hashes of the recovery codes are kept.
    expect(stored?.recoveryCodeHashes).toHaveLength(10);
    for (const code of recoveryCodes) {
      expect(JSON.stringify(stored)).not.toContain(code);
    }
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(true);
    expect(await context.identity.findSession(ada.session.token)).not.toBeNull();
    expect(await context.identity.findSession(other.session.token)).toBeNull();
    expect(context.notifier.sent).toEqual([
      { type: 'two-factor-enabled', email: 'ada@example.com', firstName: 'Ada', locale: 'fr' },
    ]);
  });

  it('counts wrong first codes and locks the account’s two-factor checks', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    const { secret } = await context.startSetup.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      clientIp: ip,
    });
    const attempt = (code: string) =>
      context.enable.execute({ sessionToken: ada.session.token, code, clientIp: ip });
    for (const remaining of [4, 3, 2, 1]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(attempt(context.wrongCode(secret))).rejects.toMatchObject({
        name: 'InvalidCodeError',
        remainingAttempts: remaining,
      });
    }
    await expect(attempt(context.wrongCode(secret))).rejects.toMatchObject({
      name: 'AttemptsLockedError',
      retryAfterSeconds: 900,
    });
    // Locked: even the right code waits.
    await expect(attempt(context.code(secret))).rejects.toBeInstanceOf(AttemptsLockedError);
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(false);
    context.advance(901);
    await expect(attempt(context.code(secret))).resolves.toHaveLength(10);
  });

  it('refuses to turn on what has no pending setup, or is on already', async () => {
    const context = setup();
    const bob = await context.person('bob@example.com', 'Bob');
    await expect(
      context.enable.execute({ sessionToken: bob.session.token, code: '123456', clientIp: ip }),
    ).rejects.toBeInstanceOf(TwoFactorSetupNotStartedError);

    const ada = await context.enrolled('ada@example.com');
    await expect(
      context.enable.execute({
        sessionToken: ada.session.token,
        code: context.code(ada.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorAlreadyEnabledError);
    await expect(
      context.startSetup.execute({
        sessionToken: ada.session.token,
        currentPassword: password,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorAlreadyEnabledError);
    // Still the secret it was turned on with.
    expect(context.twoFactors.rows.get(ada.account.id)?.encryptedSecret).toBe(`enc(${ada.secret})`);
  });

  it('acts on the session’s account only', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const bob = await context.person('bob@example.com', 'Bob');
    // Bob has nothing pending, whatever Ada's state and codes.
    await expect(
      context.enable.execute({
        sessionToken: bob.session.token,
        code: context.code(ada.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorSetupNotStartedError);
    await expect(
      context.disable.execute({
        sessionToken: bob.session.token,
        currentPassword: password,
        code: context.code(ada.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorNotEnabledError);
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(true);
  });
});

describe('two-factor authentication of an account without a password (#32)', () => {
  it('turns it on with a recent sign-in in place of the password', async () => {
    const context = setup();
    const ada = await context.viaProvider();
    const { secret } = await context.startSetup.execute({
      sessionToken: ada.session.token,
      currentPassword: undefined,
      clientIp: ip,
    });
    const recoveryCodes = await context.enable.execute({
      sessionToken: ada.session.token,
      code: context.code(secret),
      clientIp: ip,
    });
    expect(recoveryCodes).toHaveLength(10);
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(true);
    // A password given by mistake is ignored: the account has none.
    const fresh = await context.regenerate.execute({
      sessionToken: ada.session.token,
      currentPassword: 'anything',
      clientIp: ip,
    });
    expect(fresh).toHaveLength(10);
  });

  it('asks for a new sign-in once the session’s is older than 10 minutes', async () => {
    const context = setup();
    const ada = await context.viaProvider();
    context.advance(601);
    const setupRefused = await context.startSetup
      .execute({ sessionToken: ada.session.token, currentPassword: undefined, clientIp: ip })
      .catch((error: unknown) => error);
    expect(setupRefused).toBeInstanceOf(ReauthenticationRequiredError);
    expect(setupRefused).toMatchObject({ maxAgeSeconds: 600 });
    expect(context.twoFactors.rows.size).toBe(0);

    // A new sign-in, by the provider, is recent again.
    const again = await context.viaProvider();
    const { secret } = await context.startSetup.execute({
      sessionToken: again.session.token,
      currentPassword: undefined,
      clientIp: ip,
    });
    await context.enable.execute({
      sessionToken: again.session.token,
      code: context.code(secret),
      clientIp: ip,
    });
    context.advance(601);
    await expect(
      context.regenerate.execute({
        sessionToken: again.session.token,
        currentPassword: undefined,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(ReauthenticationRequiredError);
    await expect(
      context.disable.execute({
        sessionToken: again.session.token,
        currentPassword: undefined,
        code: context.code(secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(ReauthenticationRequiredError);
    expect((await context.identity.findById(again.account.id))?.twoFactor).toBe(true);
  });

  it('still needs the second factor to turn it off', async () => {
    const context = setup();
    const ada = await context.viaProvider();
    const { secret } = await context.startSetup.execute({
      sessionToken: ada.session.token,
      currentPassword: undefined,
      clientIp: ip,
    });
    const recoveryCodes = await context.enable.execute({
      sessionToken: ada.session.token,
      code: context.code(secret),
      clientIp: ip,
    });
    context.advance(30);
    await expect(
      context.disable.execute({
        sessionToken: ada.session.token,
        currentPassword: undefined,
        code: context.wrongCode(secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(InvalidCodeError);
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(true);
    await context.disable.execute({
      sessionToken: ada.session.token,
      currentPassword: undefined,
      recoveryCode: recoveryCodes[0]!,
      clientIp: ip,
    });
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(false);
  });

  it('never lets a recent sign-in stand in for an existing password', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    await expect(
      context.startSetup.execute({
        sessionToken: ada.session.token,
        currentPassword: undefined,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(CurrentPasswordRequiredError);
    const enrolled = await context.enrolled('bob@example.com', 'Bob');
    await expect(
      context.regenerate.execute({
        sessionToken: enrolled.session.token,
        currentPassword: undefined,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(CurrentPasswordRequiredError);
    await expect(
      context.disable.execute({
        sessionToken: enrolled.session.token,
        currentPassword: undefined,
        code: context.code(enrolled.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(CurrentPasswordRequiredError);
    expect(context.twoFactors.rows.size).toBe(1);
  });

  it('counts these changes per visitor address', async () => {
    const context = setup();
    const ada = await context.viaProvider();
    const rule = IDENTITY_RATE_LIMITS.currentPasswordPerIp;
    context.rateLimiter.hits.set(`${rule.name}:${ip}`, rule.limit);
    await expect(
      context.startSetup.execute({
        sessionToken: ada.session.token,
        currentPassword: undefined,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(RateLimitExceededError);
  });
});

describe('signing in with two-factor authentication on (#432)', () => {
  it('opens no session for the password alone: a pending token for the second step', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const sessionsBefore = context.identity.sessions.size;

    const required = await context.firstStep('ada@example.com');

    expect(required.pendingToken).toBe('pending_token_3');
    expect(required.expiresAt).toEqual(new Date('2026-12-10T10:05:30Z'));
    // Nothing of the token in what a log would hold.
    expect(required.message).not.toContain(required.pendingToken);
    expect(context.identity.sessions.size).toBe(sessionsBefore);
    // Stored as a digest, with the account and how the first step was passed.
    expect([...context.challenges.rows.values()]).toEqual([
      {
        tokenHash: 'digest(pending_token_3)',
        accountId: ada.account.id,
        firstStep: 'password',
        failures: 0,
        expiresAt: new Date('2026-12-10T10:05:30Z'),
      },
    ]);
    // The pending token is no session.
    expect(await context.identity.findSession(required.pendingToken)).toBeNull();
    // A wrong password is still a wrong password, and says nothing of two-factor.
    await expect(
      context.signIn.execute({ email: 'ada@example.com', password: 'nope', clientIp: ip }),
    ).rejects.toMatchObject({ name: 'InvalidCredentialsError' });
  });

  it('opens the session with a code of the authenticator application', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const { pendingToken } = await context.firstStep('ada@example.com');

    const signedIn = await context.complete.execute({
      pendingToken,
      code: context.code(ada.secret),
      clientIp: ip,
    });

    expect(signedIn.account.id).toBe(ada.account.id);
    expect(signedIn.recoveryCodesRemaining).toBeNull();
    // Both steps are recorded on the session (ADR-028 § 3).
    expect(await context.identity.findSession(signedIn.session.token)).toMatchObject({
      accountId: ada.account.id,
      assurance: { methods: ['pwd', 'otp'], twoFactorAt: expect.any(Date) },
    });
    // Spent by its use.
    expect(context.challenges.rows.size).toBe(0);
    await expect(
      context.complete.execute({ pendingToken, code: context.code(ada.secret, 1), clientIp: ip }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
  });

  it('accepts the previous and the next step, and nothing further', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    // Two steps later than the code that turned it on: the previous step is still unused.
    context.advance(30);
    for (const drift of [-1, 1]) {
      // oxlint-disable-next-line no-await-in-loop
      const { pendingToken } = await context.firstStep('ada@example.com');
      // oxlint-disable-next-line no-await-in-loop
      await context.complete.execute({
        pendingToken,
        code: context.code(ada.secret, drift),
        clientIp: ip,
      });
    }
    const { pendingToken } = await context.firstStep('ada@example.com');
    await expect(
      context.complete.execute({ pendingToken, code: context.code(ada.secret, 2), clientIp: ip }),
    ).rejects.toBeInstanceOf(InvalidCodeError);
  });

  it('accepts a code once: the same code, or an earlier one, is refused afterwards', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const code = context.code(ada.secret);
    const earlier = context.code(ada.secret, -1);
    const first = await context.firstStep('ada@example.com');
    await context.complete.execute({ pendingToken: first.pendingToken, code, clientIp: ip });

    // Someone who saw the code and knows the password, within its window.
    const second = await context.firstStep('ada@example.com');
    await expect(
      context.complete.execute({ pendingToken: second.pendingToken, code, clientIp: ip }),
    ).rejects.toMatchObject({ name: 'InvalidCodeError', remainingAttempts: 4 });
    await expect(
      context.complete.execute({ pendingToken: second.pendingToken, code: earlier, clientIp: ip }),
    ).rejects.toMatchObject({ name: 'InvalidCodeError', remainingAttempts: 3 });
    // The code that turned two-factor on was spent by it too.
    context.advance(-30);
    await expect(
      context.complete.execute({
        pendingToken: second.pendingToken,
        code: context.code(ada.secret),
        clientIp: ip,
      }),
    ).rejects.toMatchObject({ name: 'InvalidCodeError', remainingAttempts: 2 });
    context.advance(30);
    // The next step's code is a new one.
    const signedIn = await context.complete.execute({
      pendingToken: second.pendingToken,
      code: context.code(ada.secret, 1),
      clientIp: ip,
    });
    expect(signedIn.session.token).toEqual(expect.any(String));
  });

  it('opens the session with a recovery code, spent by its use', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const [recoveryCode] = ada.recoveryCodes;
    const first = await context.firstStep('ada@example.com');

    const signedIn = await context.complete.execute({
      pendingToken: first.pendingToken,
      // Typed in lower case, without the hyphen.
      recoveryCode: recoveryCode!.replace('-', '').toLowerCase(),
      clientIp: ip,
    });
    expect(signedIn.recoveryCodesRemaining).toBe(9);
    expect(await context.identity.findSession(signedIn.session.token)).not.toBeNull();
    expect(context.twoFactors.rows.get(ada.account.id)?.recoveryCodeHashes).toHaveLength(9);

    const second = await context.firstStep('ada@example.com');
    await expect(
      context.complete.execute({
        pendingToken: second.pendingToken,
        recoveryCode: recoveryCode!,
        clientIp: ip,
      }),
    ).rejects.toMatchObject({ name: 'InvalidCodeError', remainingAttempts: 4 });
    const withAnother = await context.complete.execute({
      pendingToken: second.pendingToken,
      recoveryCode: ada.recoveryCodes[1]!,
      clientIp: ip,
    });
    expect(withAnother.recoveryCodesRemaining).toBe(8);
  });

  it('spends the pending token with the fifth wrong code and locks the account’s second step', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const { pendingToken } = await context.firstStep('ada@example.com');
    const sessionsBefore = context.identity.sessions.size;
    const attempt = (code: string, token = pendingToken) =>
      context.complete.execute({ pendingToken: token, code, clientIp: ip });

    for (const remaining of [4, 3, 2, 1]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(attempt(context.wrongCode(ada.secret))).rejects.toMatchObject({
        name: 'InvalidCodeError',
        remainingAttempts: remaining,
      });
    }
    await expect(attempt(context.wrongCode(ada.secret))).rejects.toMatchObject({
      name: 'AttemptsLockedError',
      retryAfterSeconds: 900,
    });
    // The token is spent: even the right code opens nothing with it.
    expect(context.challenges.rows.size).toBe(0);
    await expect(attempt(context.code(ada.secret))).rejects.toBeInstanceOf(
      TwoFactorTokenInvalidError,
    );
    // The lock is the account's: a new first step gives a token that waits too, and is spent.
    const again = await context.firstStep('ada@example.com');
    await expect(attempt(context.code(ada.secret), again.pendingToken)).rejects.toBeInstanceOf(
      AttemptsLockedError,
    );
    await expect(
      context.complete.execute({
        pendingToken: again.pendingToken,
        recoveryCode: ada.recoveryCodes[0]!,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
    expect(context.identity.sessions.size).toBe(sessionsBefore);

    context.advance(901);
    const later = await context.firstStep('ada@example.com');
    await expect(attempt(context.code(ada.secret), later.pendingToken)).resolves.toMatchObject({
      account: { id: ada.account.id },
    });
  });

  it('gives a pending token five tries, whatever the account’s count', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const { pendingToken } = await context.firstStep('ada@example.com');
    const wrong = () =>
      context.complete.execute({
        pendingToken,
        code: context.wrongCode(ada.secret),
        clientIp: ip,
      });
    for (let failure = 0; failure < 3; failure += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(wrong()).rejects.toBeInstanceOf(InvalidCodeError);
    }
    // The person signs in elsewhere meanwhile: the account's count starts over, the token's not.
    const elsewhere = await context.firstStep('ada@example.com');
    await context.complete.execute({
      pendingToken: elsewhere.pendingToken,
      code: context.code(ada.secret),
      clientIp: ip,
    });
    await expect(wrong()).rejects.toMatchObject({ name: 'InvalidCodeError', remainingAttempts: 1 });
    await expect(wrong()).rejects.toMatchObject({ name: 'InvalidCodeError', remainingAttempts: 0 });
    await expect(
      context.complete.execute({ pendingToken, code: context.code(ada.secret, 1), clientIp: ip }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
  });

  it('refuses an unknown and an expired pending token', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    await expect(
      context.complete.execute({
        pendingToken: 'pending_token_999',
        code: context.code(ada.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);

    const { pendingToken } = await context.firstStep('ada@example.com');
    context.advance(300);
    await expect(
      context.complete.execute({ pendingToken, code: context.code(ada.secret), clientIp: ip }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
    // Neither counted against the account: no code was checked.
    expect(context.counters.rows.get(`two-factor-code:${ada.account.id}`)?.failures).toBe(0);
    // An expired token is forgotten when the account signs in again.
    await context.firstStep('ada@example.com');
    expect(context.challenges.rows.size).toBe(1);
  });

  it('holds a pending token to its account: another person’s code opens nothing', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const bob = await context.enrolled('bob@example.com', 'Bob');
    const adas = await context.firstStep('ada@example.com');

    await expect(
      context.complete.execute({
        pendingToken: adas.pendingToken,
        code: context.code(bob.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(InvalidCodeError);
    await expect(
      context.complete.execute({
        pendingToken: adas.pendingToken,
        recoveryCode: bob.recoveryCodes[0]!,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(InvalidCodeError);
    // Bob's recovery code is still his.
    expect(context.twoFactors.rows.get(bob.account.id)?.recoveryCodeHashes).toHaveLength(10);
    const signedIn = await context.complete.execute({
      pendingToken: adas.pendingToken,
      code: context.code(ada.secret),
      clientIp: ip,
    });
    expect(signedIn.account.id).toBe(ada.account.id);
  });

  it('refuses a suspended account at both steps', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const { pendingToken } = await context.firstStep('ada@example.com');
    await context.manage.suspend(ada.account.id);

    await expect(
      context.complete.execute({ pendingToken, code: context.code(ada.secret), clientIp: ip }),
    ).rejects.toBeInstanceOf(AccountSuspendedError);
    expect(context.challenges.rows.size).toBe(0);
    await expect(
      context.signIn.execute({ email: 'ada@example.com', password, clientIp: ip }),
    ).rejects.toBeInstanceOf(AccountSuspendedError);
    expect(context.challenges.rows.size).toBe(0);
    expect(context.identity.sessions.size).toBe(0);
  });

  it('counts the second step per visitor address', async () => {
    const context = setup();
    const limit = IDENTITY_RATE_LIMITS.twoFactorCodePerIp.limit;
    for (let call = 0; call < limit; call += 1) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(
        context.complete.execute({ pendingToken: 'unknown', code: '123456', clientIp: ip }),
      ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
    }
    await expect(
      context.complete.execute({ pendingToken: 'unknown', code: '123456', clientIp: ip }),
    ).rejects.toBeInstanceOf(RateLimitExceededError);
    await expect(
      context.complete.execute({
        pendingToken: 'unknown',
        code: '123456',
        clientIp: '203.0.113.8',
      }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
  });

  it('asks for the second step after a provider’s return too', async () => {
    const context = setup();
    const ada = await context.enrolled('github-user@example.com');
    await context.providers.save(
      OAuthProviderSettings.configure({
        provider: 'github',
        type: 'github',
        clientId: 'id',
        encryptedClientSecret: 'enc(s)',
        encryptedPrivateKey: null,
        redirectUri: 'https://app.example.com/auth/callback',
        enabled: true,
        options: {},
        now: new Date(),
      }),
    );
    const sessionsBefore = context.identity.sessions.size;

    const required = await context.refused(
      context.completeOAuth.execute({
        provider: 'github',
        state: 'state_1',
        code: 'c',
        clientIp: ip,
      }),
    );

    expect(context.identity.sessions.size).toBe(sessionsBefore);
    expect([...context.challenges.rows.values()]).toMatchObject([
      { accountId: ada.account.id, firstStep: 'oauth:github' },
    ]);
    const signedIn = await context.complete.execute({
      pendingToken: required.pendingToken,
      code: context.code(ada.secret),
      clientIp: ip,
    });
    expect(signedIn.account.id).toBe(ada.account.id);
  });
});

describe('password reset with two-factor authentication on (#432)', () => {
  it('sets the new password and requires the second step: the reset is no way around it', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const stale = await context.firstStep('ada@example.com');
    await context.requestReset.execute({ email: 'ada@example.com', clientIp: ip });
    const token = context.identity.sentResetTokens.at(-1)!;

    const required = await context.refused(
      context.completeReset.execute({ token, newPassword: 'brand-new-password', clientIp: ip }),
    );

    // The password changed and every session ended, but none was opened.
    expect(context.identity.sessions.size).toBe(0);
    expect(context.identity.passwords.get(ada.account.id)).toBe('brand-new-password');
    expect([...context.challenges.rows.values()]).toMatchObject([
      { accountId: ada.account.id, firstStep: 'password-reset' },
    ]);
    // A sign-in that waited for its second step with the old password is over.
    await expect(
      context.complete.execute({
        pendingToken: stale.pendingToken,
        code: context.code(ada.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
    // The link is spent.
    await expect(
      context.completeReset.execute({ token, newPassword: 'another-password', clientIp: ip }),
    ).rejects.toMatchObject({ name: 'ResetTokenInvalidError' });
    // Two-factor is untouched, and its second step opens the session.
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(true);
    const signedIn = await context.complete.execute({
      pendingToken: required.pendingToken,
      code: context.code(ada.secret),
      clientIp: ip,
    });
    expect(await context.identity.findSession(signedIn.session.token)).not.toBeNull();
    // The new password alone still opens nothing.
    await context.refused(
      context.signIn.execute({
        email: 'ada@example.com',
        password: 'brand-new-password',
        clientIp: ip,
      }),
    );
  });
});

describe('recovery codes (#432)', () => {
  it('replaces them for the password: the previous ones stop working', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');

    const fresh = await context.regenerate.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      clientIp: ip,
    });

    expect(fresh).toHaveLength(10);
    expect(fresh).not.toEqual(ada.recoveryCodes);
    const { pendingToken } = await context.firstStep('ada@example.com');
    await expect(
      context.complete.execute({ pendingToken, recoveryCode: ada.recoveryCodes[0]!, clientIp: ip }),
    ).rejects.toBeInstanceOf(InvalidCodeError);
    const signedIn = await context.complete.execute({
      pendingToken,
      recoveryCode: fresh[0]!,
      clientIp: ip,
    });
    expect(signedIn.recoveryCodesRemaining).toBe(9);
  });

  it('needs the password, and two-factor to be on', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    await expect(
      context.regenerate.execute({
        sessionToken: ada.session.token,
        currentPassword: 'nope',
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(InvalidCurrentPasswordError);
    expect(context.twoFactors.rows.get(ada.account.id)?.recoveryCodeHashes).toHaveLength(10);

    const bob = await context.person('bob@example.com', 'Bob');
    await context.startSetup.execute({
      sessionToken: bob.session.token,
      currentPassword: password,
      clientIp: ip,
    });
    // A pending setup has no recovery codes to replace.
    await expect(
      context.regenerate.execute({
        sessionToken: bob.session.token,
        currentPassword: password,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorNotEnabledError);
  });
});

describe('turning two-factor authentication off (#432)', () => {
  it('takes the password and a code: the other sessions end and the address is told', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const first = await context.firstStep('ada@example.com');
    const other = await context.complete.execute({
      pendingToken: first.pendingToken,
      code: context.code(ada.secret),
      clientIp: ip,
    });
    const waiting = await context.firstStep('ada@example.com');
    context.notifier.sent.length = 0;

    await context.disable.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      code: context.code(ada.secret, 1),
      clientIp: ip,
    });

    expect(context.twoFactors.rows.size).toBe(0);
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(false);
    expect(await context.identity.findSession(ada.session.token)).not.toBeNull();
    expect(await context.identity.findSession(other.session.token)).toBeNull();
    expect(context.notifier.sent).toEqual([
      { type: 'two-factor-disabled', email: 'ada@example.com', firstName: 'Ada', locale: 'fr' },
    ]);
    // The sign-in that waited for a second step is over; a new one needs none.
    await expect(
      context.complete.execute({
        pendingToken: waiting.pendingToken,
        recoveryCode: ada.recoveryCodes[0]!,
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
    const signedIn = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    expect(signedIn.session.token).toEqual(expect.any(String));
  });

  it('takes a recovery code in place of the code', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    await context.disable.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      recoveryCode: ada.recoveryCodes[3]!,
      clientIp: ip,
    });
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(false);
  });

  it('needs both: neither the password alone nor the code alone', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    await expect(
      context.disable.execute({
        sessionToken: ada.session.token,
        currentPassword: 'nope',
        code: context.code(ada.secret),
        clientIp: ip,
      }),
    ).rejects.toMatchObject({ name: 'InvalidCurrentPasswordError', remainingAttempts: 4 });
    // The code given with a wrong password was not checked, so not spent.
    const attempt = (code: string) =>
      context.disable.execute({
        sessionToken: ada.session.token,
        currentPassword: password,
        code,
        clientIp: ip,
      });
    for (const remaining of [4, 3, 2, 1]) {
      // oxlint-disable-next-line no-await-in-loop
      await expect(attempt(context.wrongCode(ada.secret))).rejects.toMatchObject({
        name: 'InvalidCodeError',
        remainingAttempts: remaining,
      });
    }
    await expect(attempt(context.wrongCode(ada.secret))).rejects.toBeInstanceOf(
      AttemptsLockedError,
    );
    await expect(attempt(context.code(ada.secret))).rejects.toBeInstanceOf(AttemptsLockedError);
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(true);
    // The same lock holds the second step of a sign-in.
    const { pendingToken } = await context.firstStep('ada@example.com');
    await expect(
      context.complete.execute({ pendingToken, code: context.code(ada.secret), clientIp: ip }),
    ).rejects.toBeInstanceOf(AttemptsLockedError);

    context.advance(901);
    await attempt(context.code(ada.secret));
    expect((await context.identity.findById(ada.account.id))?.twoFactor).toBe(false);
  });

  it('refuses when two-factor is not on', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    await expect(
      context.disable.execute({
        sessionToken: ada.session.token,
        currentPassword: password,
        code: '123456',
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorNotEnabledError);
  });
});

describe('an admin turns a person’s two-factor authentication off (#432)', () => {
  it('removes it, tells the address and ends the sessions (ADR-028 § 4)', async () => {
    const context = setup();
    const ada = await context.enrolled('ada@example.com');
    const waiting = await context.firstStep('ada@example.com');
    context.notifier.sent.length = 0;

    await context.turnOff.execute(ada.account.id);

    expect(context.twoFactors.rows.size).toBe(0);
    // A factor is gone: every session ends, told to the application as the admin's.
    expect(await context.identity.findSession(ada.session.token)).toBeNull();
    expect(context.identity.revocations.at(-1)).toEqual({
      accountId: ada.account.id,
      sessionIds: [expect.stringMatching(/^ses_/)],
      reason: 'admin',
    });
    expect(context.notifier.sent).toEqual([
      { type: 'two-factor-disabled', email: 'ada@example.com', firstName: 'Ada', locale: 'fr' },
    ]);
    await expect(
      context.complete.execute({
        pendingToken: waiting.pendingToken,
        code: context.code(ada.secret),
        clientIp: ip,
      }),
    ).rejects.toBeInstanceOf(TwoFactorTokenInvalidError);
    // The password alone signs in again, and two-factor can be set up anew.
    const again = await context.signIn.execute({
      email: 'ada@example.com',
      password,
      clientIp: ip,
    });
    await context.startSetup.execute({
      sessionToken: again.session.token,
      currentPassword: password,
      clientIp: ip,
    });
  });

  it('drops a pending setup silently, changes nothing otherwise, and knows its accounts', async () => {
    const context = setup();
    const ada = await context.person('ada@example.com');
    await context.turnOff.execute(ada.account.id);
    await context.startSetup.execute({
      sessionToken: ada.session.token,
      currentPassword: password,
      clientIp: ip,
    });
    await context.turnOff.execute(ada.account.id);
    expect(context.twoFactors.rows.size).toBe(0);
    expect(context.notifier.sent).toEqual([]);
    await expect(context.turnOff.execute('usr_unknown')).rejects.toBeInstanceOf(
      AccountNotFoundError,
    );
  });
});
