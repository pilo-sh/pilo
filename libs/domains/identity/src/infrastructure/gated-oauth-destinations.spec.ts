import type { SecretCipher } from '@pilo/encryption';
import { OutboundGate, type Resolver } from '@pilo/outbound';
import { describe, expect, it, vi } from 'vitest';
import { ConfigureOAuthProvider } from '../application/configure-oauth-provider.js';
import { InMemoryOAuthProviders } from '../application/testing.js';
import { OAuthProviderUrlRefusedError } from '../domain/errors.js';
import { GatedOAuthDestinations } from './gated-oauth-destinations.js';

const cipher: SecretCipher = {
  encrypt: (plaintext) => `enc(${plaintext})`,
  decrypt: (ciphertext) => ciphertext.slice(4, -1),
};
const resolveTo =
  (...addresses: string[]): Resolver =>
  async () =>
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
const unresolved: Resolver = async () => {
  throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' });
};

const oidc = (discoveryUrl: string) => ({
  provider: 'okta',
  type: 'oidc' as const,
  displayName: 'Okta',
  options: { discoveryUrl },
  clientId: 'client',
  clientSecret: 'secret',
  redirectUri: 'https://app.example.com/auth/callback',
  enabled: true,
});
const gitlab = (issuer: string) => ({
  provider: 'gitlab',
  type: 'gitlab' as const,
  options: { issuer },
  clientId: 'client',
  clientSecret: 'secret',
  redirectUri: 'https://app.example.com/auth/callback',
  enabled: true,
});

function configuring(policy: 'public-only' | 'operator-choice', resolver: Resolver) {
  const providers = new InMemoryOAuthProviders();
  const configure = new ConfigureOAuthProvider(
    providers,
    cipher,
    new GatedOAuthDestinations(new OutboundGate(policy, resolver)),
  );
  return { providers, configure };
}

describe('configuring an OAuth provider on an operated instance', () => {
  it.each([
    'https://127.0.0.1/.well-known/openid-configuration',
    'https://localhost:8443/.well-known/openid-configuration',
    'https://2130706433/.well-known/openid-configuration',
    'https://0x7f.1/.well-known/openid-configuration',
    'https://[::1]/.well-known/openid-configuration',
    'https://[::ffff:10.0.0.1]/.well-known/openid-configuration',
    'https://169.254.169.254/latest/meta-data',
    'https://keycloak/.well-known/openid-configuration',
    'https://idp.internal/.well-known/openid-configuration',
    'https://user:pass@idp.example.com/.well-known/openid-configuration',
  ])('refuses the discovery document %s', async (discoveryUrl) => {
    const { configure, providers } = configuring('public-only', resolveTo('93.184.215.14'));
    const error = await configure.execute(oidc(discoveryUrl)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OAuthProviderUrlRefusedError);
    expect(error).toMatchObject({ field: 'discoveryUrl' });
    expect(providers.rows.size).toBe(0);
  });

  it('refuses a discovery host resolving to a private address, without saying which', async () => {
    const { configure, providers } = configuring('public-only', resolveTo('10.12.0.7'));
    const error = await configure
      .execute(oidc('https://idp.example.com/.well-known/openid-configuration'))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OAuthProviderUrlRefusedError);
    expect((error as Error).message).not.toContain('10.12.0.7');
    expect(providers.rows.size).toBe(0);
  });

  it('refuses a self-hosted GitLab on a private address', async () => {
    const { configure, providers } = configuring('public-only', resolveTo('192.168.1.10'));
    const error = await configure
      .execute(gitlab('https://gitlab.example.com'))
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: 'OAuthProviderUrlRefusedError', field: 'issuer' });
    expect(providers.rows.size).toBe(0);
  });

  it('accepts public providers, and a name that does not resolve yet', async () => {
    const { configure, providers } = configuring('public-only', resolveTo('93.184.215.14'));
    await configure.execute(oidc('https://idp.example.com/.well-known/openid-configuration'));
    await configure.execute(gitlab('https://gitlab.example.com'));
    expect([...providers.rows.keys()]).toEqual(['okta', 'gitlab']);
    await configuring('public-only', unresolved).configure.execute(
      oidc('https://later.example.com/.well-known/openid-configuration'),
    );
  });
});

describe('configuring an OAuth provider on a self-hosted instance', () => {
  it.each([
    'https://localhost:8443/realms/main/.well-known/openid-configuration',
    'https://keycloak/realms/main/.well-known/openid-configuration',
    'https://10.0.0.5/.well-known/openid-configuration',
  ])('accepts the local provider %s, without resolving it', async (discoveryUrl) => {
    const resolver = vi.fn(unresolved);
    const { configure, providers } = configuring('operator-choice', resolver);
    await configure.execute(oidc(discoveryUrl));
    expect(providers.rows.get('okta')?.options).toMatchObject({ discoveryUrl });
    expect(resolver).not.toHaveBeenCalled();
  });
});
