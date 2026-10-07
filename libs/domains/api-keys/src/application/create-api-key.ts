import { generateId } from '@pilo-platform/ids';
import { ApiKey } from '../domain/api-key.js';
import { API_KEY_ID_PREFIX } from '../domain/api-keys.constants.js';
import type { ApiKeyRepository, ApiKeySecrets, Clock, CreatedApiKey } from './api-keys.types.js';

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
  }): Promise<CreatedApiKey> {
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
