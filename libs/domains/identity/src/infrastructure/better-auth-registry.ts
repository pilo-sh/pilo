import type { SecretCipher } from '@pilo-platform/encryption';
import type { Database } from '@pilo-platform/database';
import type { OAuthProviderRepository } from '../application/identity.types.js';
import type { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import { createBetterAuth } from './better-auth.js';
import type {
  BetterAuthDependencies,
  BetterAuthInstance,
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
// when the providers change; every API replica notices the change on its next OAuth call.
export class BetterAuthRegistry {
  private built: { fingerprint: string; auth: BetterAuthInstance } | undefined;
  private building: Promise<BetterAuthInstance> | undefined;

  constructor(
    private readonly db: Database,
    private readonly dependencies: BetterAuthDependencies,
    private readonly providers: OAuthProviderRepository,
    private readonly cipher: SecretCipher,
  ) {}

  // For everything but OAuth: the providers do not matter, the current instance is enough.
  current(): Promise<BetterAuthInstance> {
    return this.built ? Promise.resolve(this.built.auth) : this.refreshed();
  }

  // For OAuth: reloads the providers and rebuilds when they changed.
  refreshed(): Promise<BetterAuthInstance> {
    this.building ??= this.rebuildIfChanged().finally(() => {
      this.building = undefined;
    });
    return this.building;
  }

  private async rebuildIfChanged(): Promise<BetterAuthInstance> {
    const providers = await this.providers.list();
    const current = fingerprint(providers);
    if (this.built?.fingerprint !== current) {
      this.built = {
        fingerprint: current,
        auth: createBetterAuth(this.db, this.dependencies, this.socialProviders(providers)),
      };
    }
    return this.built.auth;
  }

  private socialProviders(
    providers: OAuthProviderSettings[],
  ): Record<string, SocialProviderOptions> {
    return Object.fromEntries(
      providers
        .filter((provider) => provider.enabled)
        .map((provider) => {
          const state = provider.toState();
          return [
            state.provider,
            {
              clientId: state.clientId,
              clientSecret: this.cipher.decrypt(state.encryptedClientSecret),
              redirectURI: state.redirectUri,
            },
          ];
        }),
    );
  }
}
