import type { SecretCipher } from '@pilo/encryption';
import { RateLimitExceededError } from '@pilo/rate-limit';
import { describe, expect, it } from 'vitest';
import {
  IdentityInvalidError,
  OAuthDeniedError,
  OAuthEmailAlreadyUsedError,
  OAuthFailedError,
  OAuthProviderNotConfiguredError,
  OAuthStateInvalidError,
} from '../domain/errors.js';
import { CompleteOAuth } from './complete-oauth.js';
import { IDENTITY_RATE_LIMITS } from './identity.constants.js';
import { ConfigureOAuthProvider } from './configure-oauth-provider.js';
import { ListSignInProviders } from './list-sign-in-providers.js';
import { StartOAuth } from './start-oauth.js';
import {
  CountingRateLimiter,
  InMemoryIdentity,
  InMemoryOAuthProviders,
  secondStepOf,
} from './testing.js';

const now = new Date('2026-10-01T10:00:00Z');
const cipher: SecretCipher = {
  encrypt: (plaintext) => `enc(${plaintext})`,
  decrypt: (ciphertext) => ciphertext.slice(4, -1),
};
const github = {
  provider: 'github',
  type: 'github' as const,
  options: {},
  clientId: 'Iv1.abc',
  clientSecret: 'github-secret',
  redirectUri: 'https://app.example.com/auth/callback',
  enabled: true,
};

async function setup() {
  const identity = new InMemoryIdentity(() => now);
  const providers = new InMemoryOAuthProviders();
  const configure = new ConfigureOAuthProvider(
    providers,
    cipher,
    { allows: async () => true },
    () => now,
  );
  await configure.execute(github);
  const rateLimiter = new CountingRateLimiter();
  return {
    identity,
    providers,
    configure,
    start: new StartOAuth(identity, providers, rateLimiter),
    rateLimiter,
    complete: new CompleteOAuth(
      identity,
      identity,
      providers,
      new CountingRateLimiter(),
      secondStepOf(identity, () => new Date()),
    ),
  };
}

const clientIp = '203.0.113.7';
const callback = { provider: 'github', state: 'state_1', code: 'code', clientIp };

describe('OAuth providers (admin)', () => {
  it('stores the client secret encrypted and keeps it when omitted', async () => {
    const { providers, configure } = await setup();
    expect(providers.rows.get('github')?.encryptedClientSecret).toBe('enc(github-secret)');
    const { clientSecret: _omitted, ...withoutSecret } = github;
    await configure.execute({ ...withoutSecret, enabled: false });
    expect(providers.rows.get('github')).toMatchObject({
      encryptedClientSecret: 'enc(github-secret)',
      enabled: false,
    });
  });

  it('requires a secret the first time and a valid redirect URI', async () => {
    const { configure } = await setup();
    const { clientSecret: _omitted, ...withoutSecret } = github;
    await expect(
      configure.execute({ ...withoutSecret, provider: 'google', type: 'google' }),
    ).rejects.toThrow(IdentityInvalidError);
    await expect(configure.execute({ ...github, redirectUri: 'not-a-url' })).rejects.toThrow(
      IdentityInvalidError,
    );
  });
});

describe('OAuth sign-in', () => {
  it('starts with the locale and signs in on callback', async () => {
    const { start, complete, identity } = await setup();
    const started = await start.execute({ provider: 'github', locale: 'fr', clientIp });
    expect(started.state).toBe('state_1');
    const signedIn = await complete.execute(callback);
    expect(signedIn.account.toState()).toMatchObject({
      email: 'github-user@example.com',
      locale: 'fr',
      emailVerified: true,
    });
    expect(await identity.findSession(signedIn.session.token)).not.toBeNull();
  });

  it('counts the starts of one visitor address (#395)', async () => {
    const { start } = await setup();
    const { limit } = IDENTITY_RATE_LIMITS.oauthStartPerIp;
    for (let attempt = 0; attempt < limit; attempt += 1) {
      await start.execute({ provider: 'github', clientIp });
    }
    await expect(start.execute({ provider: 'github', clientIp })).rejects.toBeInstanceOf(
      RateLimitExceededError,
    );
    // Another visitor is not held back.
    await start.execute({ provider: 'github', clientIp: '203.0.113.8' });
  });

  it('refuses providers that are not configured or disabled', async () => {
    const { start, complete, configure } = await setup();
    await expect(start.execute({ provider: 'google', clientIp })).rejects.toThrow(
      OAuthProviderNotConfiguredError,
    );
    await configure.execute({ ...github, enabled: false });
    await expect(complete.execute(callback)).rejects.toThrow(OAuthProviderNotConfiguredError);
  });

  it('translates the provider outcomes', async () => {
    const { complete, identity } = await setup();
    await expect(complete.execute({ ...callback, error: 'access_denied' })).rejects.toThrow(
      OAuthDeniedError,
    );
    identity.oauthOutcome = 'email-already-used';
    await expect(complete.execute(callback)).rejects.toThrow(OAuthEmailAlreadyUsedError);
    identity.oauthOutcome = 'state-invalid';
    await expect(complete.execute(callback)).rejects.toThrow(OAuthStateInvalidError);
    identity.oauthOutcome = 'failed';
    await expect(complete.execute(callback)).rejects.toThrow(OAuthFailedError);
  });
});

describe('ListSignInProviders', () => {
  it('lists the enabled providers for the sign-in page', async () => {
    const { providers, configure } = await setup();
    await configure.execute({
      provider: 'okta',
      type: 'oidc',
      displayName: 'Acme SSO',
      clientId: 'okta-client',
      clientSecret: 'okta-secret',
      redirectUri: 'https://app.example.com/auth/callback',
      enabled: false,
      options: { discoveryUrl: 'https://acme.okta.com/.well-known/openid-configuration' },
    });
    expect(await new ListSignInProviders(providers).execute()).toEqual([
      { provider: 'github', type: 'github', displayName: 'github' },
    ]);
  });

  it('does not carry secrets over to another provider type', async () => {
    const { configure } = await setup();
    await expect(
      configure.execute({
        provider: 'github',
        type: 'apple',
        clientId: 'x',
        redirectUri: 'https://app.example.com/auth/callback',
        enabled: true,
        options: { teamId: 'ABCDE12345', keyId: 'KEY1234567' },
      }),
    ).rejects.toThrow(IdentityInvalidError);
  });
});
