import { describe, expect, it } from 'vitest';
import { IdentityInvalidError } from './errors.js';
import { OAuthProviderSettings } from './oauth-provider-settings.js';

const now = new Date('2026-10-01T10:00:00Z');
const base = {
  clientId: 'client',
  encryptedClientSecret: 'enc(secret)',
  encryptedPrivateKey: null,
  redirectUri: 'https://app.example.com/auth/callback',
  enabled: true,
  options: {},
  now,
};

describe('OAuthProviderSettings', () => {
  it('uses the type as id and default display name of built-in providers', () => {
    expect(
      OAuthProviderSettings.configure({ ...base, provider: 'github', type: 'github' }).toState(),
    ).toMatchObject({ provider: 'github', displayName: 'github', options: {} });
    expect(() =>
      OAuthProviderSettings.configure({ ...base, provider: 'my-github', type: 'github' }),
    ).toThrow(IdentityInvalidError);
  });

  it('keeps only the options of the type', () => {
    const microsoft = OAuthProviderSettings.configure({
      ...base,
      provider: 'microsoft',
      type: 'microsoft',
      options: { tenantId: 'organizations', discoveryUrl: 'https://ignored.example.com' },
    });
    expect(microsoft.toState().options).toEqual({ tenantId: 'organizations' });
  });

  it('requires a discovery URL, a custom id and a display name for OIDC providers', () => {
    const okta = OAuthProviderSettings.configure({
      ...base,
      provider: 'okta',
      type: 'oidc',
      displayName: 'Acme SSO',
      options: { discoveryUrl: 'https://acme.okta.com/.well-known/openid-configuration' },
    });
    expect(okta.toState().options.scopes).toEqual(['openid', 'email', 'profile']);
    for (const provider of ['google', 'password', 'Okta']) {
      expect(() =>
        OAuthProviderSettings.configure({
          ...base,
          provider,
          type: 'oidc',
          displayName: 'SSO',
          options: { discoveryUrl: 'https://acme.okta.com/.well-known/openid-configuration' },
        }),
      ).toThrow(IdentityInvalidError);
    }
    expect(() =>
      OAuthProviderSettings.configure({
        ...base,
        provider: 'okta',
        type: 'oidc',
        displayName: 'SSO',
      }),
    ).toThrow(/discoveryUrl/);
    expect(() =>
      OAuthProviderSettings.configure({
        ...base,
        provider: 'okta',
        type: 'oidc',
        options: { discoveryUrl: 'https://acme.okta.com/.well-known/openid-configuration' },
      }),
    ).toThrow(/displayName/);
  });

  it('signs Apple client secrets from a private key instead of storing a secret', () => {
    const apple = OAuthProviderSettings.configure({
      ...base,
      provider: 'apple',
      type: 'apple',
      encryptedPrivateKey: 'enc(key)',
      options: { teamId: 'ABCDE12345', keyId: 'KEY1234567' },
    });
    expect(apple.toState()).toMatchObject({
      encryptedClientSecret: null,
      encryptedPrivateKey: 'enc(key)',
    });
    expect(() =>
      OAuthProviderSettings.configure({
        ...base,
        provider: 'apple',
        type: 'apple',
        options: { teamId: 'x' },
      }),
    ).toThrow(IdentityInvalidError);
  });

  it('requires a client secret for the other providers', () => {
    expect(() =>
      OAuthProviderSettings.configure({
        ...base,
        provider: 'slack',
        type: 'slack',
        encryptedClientSecret: null,
      }),
    ).toThrow(/clientSecret/);
  });
});
