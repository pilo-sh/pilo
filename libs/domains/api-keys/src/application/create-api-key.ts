import { generateId } from '@pilo/ids';
import { ApiKey } from '../domain/api-key.js';
import { API_KEY_ID_PREFIX } from '../domain/api-keys.constants.js';
import { assertDelegable } from './delegable-scopes.js';
import type {
  ApiKeyRepository,
  ApiKeySecrets,
  Clock,
  CreatedApiKey,
  DataScopeDirectory,
} from './api-keys.types.js';

// Creating a key delegates runtime authority durably, within what the admin credential may delegate
// (assertDelegable): the issuer of the admin credential never vouches for a collection's existence.
export class CreateApiKey {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly secrets: ApiKeySecrets,
    private readonly dataScopes: DataScopeDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: {
    name: string;
    scopes: readonly string[];
    expiresAt?: Date | null;
    grantableScopes: readonly string[];
    // Transitional admin secret only: every data scope is delegable.
    everyDataScope?: boolean;
  }): Promise<CreatedApiKey> {
    await assertDelegable(this.dataScopes, input);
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
