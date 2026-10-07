import { generateId } from '@pilo-platform/ids';
import { ApiKey } from '../domain/api-key.js';
import { API_KEY_ID_PREFIX } from '../domain/api-keys.constants.js';
import { ApiKeyScopeNotGrantableError } from '../domain/errors.js';
import type { ApiKeyRepository, ApiKeySecrets, Clock, CreatedApiKey } from './api-keys.types.js';

// Creating a key delegates runtime authority durably: the key may only hold scopes the admin
// credential is allowed to delegate (requested ⊆ grantable, ADR-013 § 4), whoever calls.
export class CreateApiKey {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly secrets: ApiKeySecrets,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    name: string;
    scopes: readonly string[];
    expiresAt?: Date | null;
    grantableScopes: readonly string[];
  }): Promise<CreatedApiKey> {
    const notGrantable = input.scopes.filter((scope) => !input.grantableScopes.includes(scope));
    if (notGrantable.length > 0) {
      throw new ApiKeyScopeNotGrantableError([...new Set(notGrantable)]);
    }
    const { secret, prefix, hash } = this.secrets.generate();
    const apiKey = ApiKey.create({
      id: generateId(API_KEY_ID_PREFIX),
      name: input.name,
      prefix,
      hash,
      scopes: input.scopes,
      expiresAt: input.expiresAt ?? null,
      now: this.clock(),
    });
    await this.apiKeys.insert(apiKey);
    return { apiKey, secret };
  }
}
