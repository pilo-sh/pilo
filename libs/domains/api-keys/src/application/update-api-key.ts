import { ApiKeyNotFoundError } from '../domain/errors.js';
import { assertDelegable } from './delegable-scopes.js';
import type { ApiKeyRepository, DataScopeDirectory, UpdatedApiKey } from './api-keys.types.js';

// Renames a key or replaces its scopes, its secret unchanged. New scopes follow the creation rules
// (assertDelegable), checked before the key is looked up; a lower credential may still narrow a
// key, since every scope it keeps must be one it could delegate.
export class UpdateApiKey {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly dataScopes: DataScopeDirectory,
  ) {}

  async execute(input: {
    id: string;
    name?: string;
    scopes?: readonly string[];
    grantableScopes: readonly string[];
    everyDataScope?: boolean;
  }): Promise<UpdatedApiKey> {
    const { id, name, scopes } = input;
    if (scopes !== undefined) {
      await assertDelegable(this.dataScopes, { ...input, scopes });
    }
    const apiKey = await this.apiKeys.findById(id);
    if (!apiKey) {
      throw new ApiKeyNotFoundError(id);
    }
    const previousScopes = apiKey.toState().scopes;
    apiKey.change({ name, scopes });
    await this.apiKeys.update(apiKey);
    return { apiKey, previousScopes };
  }
}
