import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { SecretTokens } from '../application/admins.types.js';
import {
  CSRF_TOKEN_LABEL,
  SECRET_TOKEN_BYTES,
  TOKEN_DIGEST_ALGORITHM,
} from './admins.constants.js';

// 256-bit random tokens: a fast digest is enough to store them (they cannot be guessed).
export class RandomSecretTokens implements SecretTokens {
  generate(): string {
    return randomBytes(SECRET_TOKEN_BYTES).toString('base64url');
  }

  digest(token: string): string {
    return createHash(TOKEN_DIGEST_ALGORITHM).update(token).digest('hex');
  }

  csrfOf(sessionToken: string): string {
    return createHmac(TOKEN_DIGEST_ALGORITHM, sessionToken)
      .update(CSRF_TOKEN_LABEL)
      .digest('base64url');
  }
}
