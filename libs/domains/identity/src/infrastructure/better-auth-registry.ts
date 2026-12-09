import type { SecretCipher } from '@pilo/encryption';
import type { Database } from '@pilo/database';
import type { OutboundGate } from '@pilo/outbound';
import type { OAuthProviderRepository } from '../application/identity.types.js';
import { DEFAULT_OIDC_SCOPES, OIDC_PROVIDER_TYPE } from '../domain/identity.constants.js';
import type { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import { appleClientSecret } from './apple-client-secret.js';
import { createBetterAuth } from './better-auth.js';
import { BETTER_AUTH_MAX_AGE_MS, MICROSOFT_DEFAULT_TENANT } from './identity.constants.js';
import type {
  BetterAuthDependencies,
  BetterAuthInstance,
  OAuthProvidersConfiguration,
  SocialProviderOptions,
} from './identity.types.js';

function fingerprint(providers: OAuthProviderSettings[]): string {
  return providers
    .map((provider) => {
      const state = provider.toState();
      return `${state.provider}:${state.enabled}:${state.updatedAt.toISOString()}`;
    })
    .join('|');
}

// Better Auth fixes its OAuth providers when it is created, while each instance configures
// them at runtime (admin API). The registry keeps one Better Auth instance and rebuilds it
// when the providers change (every API replica notices on its next OAuth call) or once a day
// (fresh Apple client secrets). Everything Better Auth fetches for a provider goes through the
// instance's outbound gate.
export class BetterAuthRegistry {
  private built: { fingerprint: string; builtAt: number; auth: BetterAuthInstance } | undefined;
  private building: Promise<BetterAuthInstance> | undefined;

  constructor(
    private readonly db: Database,
    private readonly dependencies: BetterAuthDependencies,
    private readonly providers: OAuthProviderRepository,
    private readonly cipher: SecretCipher,
    private readonly gate: OutboundGate,
  ) {}

  // Runs a sign-in with a provider. Its calls to the provider (token, user info, keys) are made
  // by Better Auth with the global fetch, to URLs an admin set or a discovery document gave:
  // each goes through the instance's outbound gate, on the address it connects to
  // (docs/SECURITY.md → Outbound connections).
  calling<T>(work: () => Promise<T>): Promise<T> {
    return this.gate.run(work);
  }

  // For everything but OAuth: the providers do not matter, the current instance is enough.
  current(): Promise<BetterAuthInstance> {
    return this.built ? Promise.resolve(this.built.auth) : this.refreshed();
  }

  // For OAuth: reloads the providers and rebuilds when they changed.
  refreshed(): Promise<BetterAuthInstance> {
    this.building ??= this.rebuildIfNeeded().finally(() => {
      this.building = undefined;
    });
    return this.building;
  }

  private async rebuildIfNeeded(): Promise<BetterAuthInstance> {
    const providers = (await this.providers.list()).filter((provider) => provider.enabled);
    const current = fingerprint(providers);
    const expired =
      this.built !== undefined && Date.now() - this.built.builtAt > BETTER_AUTH_MAX_AGE_MS;
    if (this.built?.fingerprint !== current || expired) {
      // Building fetches the discovery document of each OIDC provider: through the gate too.
      const auth = await this.gate.run(async () => {
        const created = createBetterAuth(this.db, this.dependencies, this.configuration(providers));
        await created.$context;
        return created;
      });
      this.built = { fingerprint: current, builtAt: Date.now(), auth };
    }
    return this.built.auth;
  }

  private configuration(providers: OAuthProviderSettings[]): OAuthProvidersConfiguration {
    const configuration: OAuthProvidersConfiguration = { social: {}, generic: [] };
    for (const provider of providers) {
      const state = provider.toState();
      const clientSecret = state.encryptedClientSecret
        ? this.cipher.decrypt(state.encryptedClientSecret)
        : '';
      if (state.type === OIDC_PROVIDER_TYPE) {
        configuration.generic.push({
          providerId: state.provider,
          name: state.displayName,
          discoveryUrl: state.options.discoveryUrl ?? '',
          clientId: state.clientId,
          clientSecret,
          scopes: state.options.scopes ?? DEFAULT_OIDC_SCOPES,
          redirectURI: state.redirectUri,
          pkce: true,
        });
        continue;
      }
      const options: SocialProviderOptions = {
        clientId: state.clientId,
        clientSecret,
        redirectURI: state.redirectUri,
      };
      if (state.type === 'microsoft') {
        options.tenantId = state.options.tenantId ?? MICROSOFT_DEFAULT_TENANT;
        // The photo would be stored inline as a data URL: the profile keeps no avatar instead.
        options.disableProfilePhoto = true;
      }
      if (state.type === 'gitlab' && state.options.issuer) {
        options.issuer = state.options.issuer;
      }
      if (state.type === 'apple' && state.encryptedPrivateKey) {
        options.clientSecret = appleClientSecret({
          teamId: state.options.teamId ?? '',
          keyId: state.options.keyId ?? '',
          clientId: state.clientId,
          privateKey: this.cipher.decrypt(state.encryptedPrivateKey),
        });
      }
      configuration.social[state.type] = options;
    }
    return configuration;
  }
}
