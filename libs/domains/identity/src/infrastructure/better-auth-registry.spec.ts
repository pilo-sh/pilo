import { describe, expect, it } from 'vitest';
import type { SecretCipher } from '@pilo/encryption';
import { runInApplication, scopedApplicationId, type Database } from '@pilo/database';
import type { OutboundGate } from '@pilo/outbound';
import type { OAuthProviderRepository } from '../application/identity.types.js';
import { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import { BetterAuthRegistry } from './better-auth-registry.js';
import type {
  BetterAuthDependencies,
  BetterAuthInstance,
  OAuthProvidersConfiguration,
} from './identity.types.js';

// Each application configures its own client at the same provider.
const CLIENTS: Record<string, string> = { app_a: 'client-of-a', app_b: 'client-of-b' };

function github(clientId: string): OAuthProviderSettings {
  return OAuthProviderSettings.restore({
    provider: 'github',
    type: 'github',
    displayName: 'GitHub',
    clientId,
    encryptedClientSecret: null,
    encryptedPrivateKey: null,
    redirectUri: 'https://app.example.com/auth/callback',
    enabled: true,
    options: {},
    updatedAt: new Date('2026-12-01T00:00:00Z'),
  });
}

// Lists the providers of the application in scope, as row level security does.
const providers = {
  list: async () => [github(CLIENTS[scopedApplicationId() ?? ''] ?? 'none')],
} as unknown as OAuthProviderRepository;

const gate = { run: <T>(work: () => Promise<T>) => work() } as unknown as OutboundGate;

function setup() {
  const builds: string[] = [];
  const releases = new Map<string, () => void>();
  const registry = new BetterAuthRegistry(
    {} as Database,
    {} as BetterAuthDependencies,
    providers,
    {} as SecretCipher,
    gate,
    async (_db, _dependencies, configuration: OAuthProvidersConfiguration) => {
      const clientId = configuration.social.github?.clientId ?? 'none';
      builds.push(clientId);
      // A build holds until the test releases it, like a slow discovery document.
      await new Promise<void>((resolve) => releases.set(clientId, resolve));
      return { clientId } as unknown as BetterAuthInstance;
    },
  );
  const release = async (clientId: string) => {
    while (!releases.has(clientId)) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    releases.get(clientId)!();
  };
  return { registry, builds, release };
}

const clientOf = (auth: BetterAuthInstance) => (auth as unknown as { clientId: string }).clientId;

describe('BetterAuthRegistry (#495)', () => {
  it("never hands an application another one's instance, even while it builds", async () => {
    const { registry, builds, release } = setup();
    const ofB = runInApplication('app_b', () => registry.refreshed());
    const ofA = runInApplication('app_a', () => registry.refreshed());
    await release('client-of-b');
    await release('client-of-a');
    expect(clientOf(await ofA)).toBe('client-of-a');
    expect(clientOf(await ofB)).toBe('client-of-b');
    expect(builds.toSorted()).toEqual(['client-of-a', 'client-of-b']);
  });

  it('keeps each application its instance instead of rebuilding over the other', async () => {
    const { registry, builds, release } = setup();
    const first = runInApplication('app_a', () => registry.refreshed());
    await release('client-of-a');
    await first;
    const second = runInApplication('app_b', () => registry.refreshed());
    await release('client-of-b');
    await second;

    expect(clientOf(await runInApplication('app_a', () => registry.refreshed()))).toBe(
      'client-of-a',
    );
    expect(clientOf(await runInApplication('app_a', () => registry.current()))).toBe('client-of-a');
    expect(clientOf(await runInApplication('app_b', () => registry.current()))).toBe('client-of-b');
    // Positive control: each application built once, nothing was rebuilt.
    expect(builds).toEqual(['client-of-a', 'client-of-b']);
  });
});
