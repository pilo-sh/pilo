import { OAuthProviderNotConfiguredError } from '../domain/errors.js';
import type { OAuthProviderName } from '../domain/identity.types.js';
import type { OAuthProviderRepository } from './identity.types.js';

// Admin: removes a provider. Accounts created with it keep their link and can sign in again
// once it is configured back.
export class RemoveOAuthProvider {
  constructor(private readonly providers: OAuthProviderRepository) {}

  async execute(input: { provider: OAuthProviderName }): Promise<void> {
    if (!(await this.providers.delete(input.provider))) {
      throw new OAuthProviderNotConfiguredError(input.provider);
    }
  }
}
