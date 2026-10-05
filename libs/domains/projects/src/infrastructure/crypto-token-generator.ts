import { createHash, randomBytes } from 'node:crypto';
import type { GeneratedToken, TokenGenerator } from '../application/projects.types.js';
import { TOKEN_BYTES, TOKEN_HASH_ALGORITHM } from './projects.constants.js';

// Secret link tokens (project invitations): only their hash is stored.
export class CryptoTokenGenerator implements TokenGenerator {
  generate(): GeneratedToken {
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    return { token, hash: this.hash(token) };
  }

  hash(token: string): string {
    return createHash(TOKEN_HASH_ALGORITHM).update(token).digest('hex');
  }
}
