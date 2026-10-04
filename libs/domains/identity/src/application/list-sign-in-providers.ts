import type { OAuthProviderRepository, SignInProvider } from './identity.types.js';

// The OAuth providers the front can show on its sign-in page (enabled ones only).
export class ListSignInProviders {
  constructor(private readonly providers: OAuthProviderRepository) {}

  async execute(): Promise<SignInProvider[]> {
    return (await this.providers.list())
      .filter((provider) => provider.enabled)
      .map((provider) => {
        const { provider: id, type, displayName } = provider.toState();
        return { provider: id, type, displayName };
      });
  }
}
