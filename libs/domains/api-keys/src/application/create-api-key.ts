import { generateId } from '@pilo-platform/ids';
import { ApiKey } from '../domain/api-key.js';
import { API_KEY_ID_PREFIX } from '../domain/api-keys.constants.js';
import { ApiKeyScopeNotGrantableError, ApiKeyScopeUnknownError } from '../domain/errors.js';
import type {
  ApiKeyRepository,
  ApiKeySecrets,
  Clock,
  CreatedApiKey,
  DataScopeDirectory,
} from './api-keys.types.js';

// Creating a key delegates runtime authority durably: the key may only hold scopes the admin
// credential is allowed to delegate (requested ⊆ grantable, ADR-013 § 4), whoever calls. A data
// scope also needs a usable collection of this instance (ADR-014 § 5): the issuer of the admin
// credential never vouches for a collection's existence.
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
    // Authorization first, from the request alone: a refused credential learns nothing of the
    // instance's collections, and none is looked up for it.
    const notGrantable = input.scopes.filter(
      (scope) =>
        !input.grantableScopes.includes(scope) &&
        !(input.everyDataScope === true && this.dataScopes.isDataScope(scope)),
    );
    if (notGrantable.length > 0) {
      throw new ApiKeyScopeNotGrantableError([...new Set(notGrantable)]);
    }
    const unusable = await this.dataScopes.unusable(
      input.scopes.filter((scope) => this.dataScopes.isDataScope(scope)),
    );
    if (unusable.length > 0) {
      throw new ApiKeyScopeUnknownError([...new Set(unusable)]);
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
