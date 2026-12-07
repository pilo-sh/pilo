import { LAST_USED_REFRESH_MS } from './api-keys.constants.js';
import type { ApiKeyRepository, ApiKeySecrets, Clock, PresentedApiKey } from './api-keys.types.js';

// Resolves the usable API key presented by a runtime caller (neither revoked nor expired), with
// the application it acts for, or null. Whether it holds the route's scope is the caller's check (apps/api InstanceAuthGuard).
export class AuthenticateApiKey {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly secrets: ApiKeySecrets,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(secret: string): Promise<PresentedApiKey | null> {
    const presented = await this.apiKeys.findByHash(this.secrets.hash(secret));
    const now = this.clock();
    if (!presented?.apiKey.isUsableAt(now)) {
      return null;
    }
    await this.apiKeys.touchLastUsed(
      presented.apiKey.id,
      presented.applicationId,
      now,
      new Date(now.getTime() - LAST_USED_REFRESH_MS),
    );
    return presented;
  }
}
