import { API_KEY_NAME_MAX_LENGTH } from './api-keys.constants.js';
import type { ApiKeyState, CreateApiKey } from './api-keys.types.js';
import { ApiKeyInvalidError } from './errors.js';

// A credential of the instance's runtime API, created and revoked through the admin API.
// Revoked keys are kept for audit and never accepted again.
export class ApiKey {
  private constructor(private state: ApiKeyState) {}

  static create(input: CreateApiKey): ApiKey {
    const name = input.name.trim();
    if (name.length === 0 || name.length > API_KEY_NAME_MAX_LENGTH) {
      throw new ApiKeyInvalidError(
        `name must contain between 1 and ${API_KEY_NAME_MAX_LENGTH} characters`,
      );
    }
    return new ApiKey({
      id: input.id,
      name,
      prefix: input.prefix,
      hash: input.hash,
      createdAt: input.now,
      lastUsedAt: null,
      revokedAt: null,
    });
  }

  static restore(state: ApiKeyState): ApiKey {
    return new ApiKey({ ...state });
  }

  // Revoking twice keeps the first revocation date.
  revoke(now: Date): void {
    if (this.state.revokedAt === null) {
      this.state = { ...this.state, revokedAt: now };
    }
  }

  get id(): string {
    return this.state.id;
  }

  get isActive(): boolean {
    return this.state.revokedAt === null;
  }

  toState(): ApiKeyState {
    return { ...this.state };
  }
}
