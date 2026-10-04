import { createHash } from 'node:crypto';
import { encodeRandom } from '@pilo-platform/ids';
import type { ApiKeySecrets, GeneratedSecret } from '../application/api-keys.types.js';
import {
  API_KEY_RANDOM_LENGTH,
  API_KEY_SECRET_PREFIX,
  API_KEY_VISIBLE_LENGTH,
} from '../domain/api-keys.constants.js';
import { API_KEY_HASH_ALGORITHM } from './api-keys.constants.js';

// 40 random base32 chars = 200 bits: a fast hash is enough, no brute force is feasible.
export class CryptoApiKeySecrets implements ApiKeySecrets {
  generate(): GeneratedSecret {
    const secret = `${API_KEY_SECRET_PREFIX}${encodeRandom(API_KEY_RANDOM_LENGTH)}`;
    return { secret, prefix: secret.slice(0, API_KEY_VISIBLE_LENGTH), hash: this.hash(secret) };
  }

  hash(secret: string): string {
    return createHash(API_KEY_HASH_ALGORITHM).update(secret).digest('hex');
  }
}
