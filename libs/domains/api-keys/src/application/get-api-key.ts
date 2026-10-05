import type { ApiKey } from '../domain/api-key.js';
import type { ApiKeyRepository } from './api-keys.types.js';

// One API key by id, for domains that bind keys to their own identities.
export class GetApiKey {
  constructor(private readonly apiKeys: ApiKeyRepository) {}

  execute(input: { apiKeyId: string }): Promise<ApiKey | null> {
    return this.apiKeys.findById(input.apiKeyId);
  }
}
