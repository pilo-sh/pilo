import type { ApiKey } from '../domain/api-key.js';
import { LAST_USED_REFRESH_MS } from './api-keys.constants.js';
import type { ApiKeyRepository, ApiKeySecrets, Clock } from './api-keys.types.js';

// Resolves the active API key presented by a runtime caller, or null.
export class AuthenticateApiKey {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly secrets: ApiKeySecrets,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(secret: string): Promise<ApiKey | null> {
    const apiKey = await this.apiKeys.findByHash(this.secrets.hash(secret));
    if (!apiKey?.isActive) {
      return null;
    }
    const now = this.clock();
    await this.apiKeys.touchLastUsed(
      apiKey.id,
      now,
      new Date(now.getTime() - LAST_USED_REFRESH_MS),
    );
    return apiKey;
  }
}
