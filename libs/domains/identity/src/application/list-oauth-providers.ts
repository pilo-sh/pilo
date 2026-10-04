import type { OAuthProviderSettings } from '../domain/oauth-provider-settings.js';
import type { OAuthProviderRepository } from './identity.types.js';

export class ListOAuthProviders {
  constructor(private readonly providers: OAuthProviderRepository) {}

  execute(): Promise<OAuthProviderSettings[]> {
    return this.providers.list();
  }
}
