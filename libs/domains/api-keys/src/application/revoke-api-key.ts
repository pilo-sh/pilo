import { ApiKeyNotFoundError } from '../domain/errors.js';
import type { ApiKeyRepository, Clock } from './api-keys.types.js';

export class RevokeApiKey {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { id: string }): Promise<void> {
    const apiKey = await this.apiKeys.findById(input.id);
    if (!apiKey) {
      throw new ApiKeyNotFoundError(input.id);
    }
    apiKey.revoke(this.clock());
    await this.apiKeys.update(apiKey);
  }
}
