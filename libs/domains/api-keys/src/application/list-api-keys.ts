import type { ApiKey } from '../domain/api-key.js';
import type { ApiKeyRepository } from './api-keys.types.js';

export class ListApiKeys {
  constructor(private readonly apiKeys: ApiKeyRepository) {}

  execute(): Promise<ApiKey[]> {
    return this.apiKeys.list();
  }
}
