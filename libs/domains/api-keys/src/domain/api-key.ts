import { API_KEY_NAME_MAX_LENGTH, API_KEY_SCOPE_MAX_LENGTH } from './api-keys.constants.js';
import type { ApiKeyState, CreateApiKey } from './api-keys.types.js';
import { ApiKeyInvalidError } from './errors.js';

// A credential of the instance's runtime API, created and revoked through the admin API. It holds
// the runtime scopes it was created with (ADR-013 § 8) and may expire. Revoked and expired keys are
// kept for audit and never accepted again.
export class ApiKey {
  private constructor(private state: ApiKeyState) {}

  static create(input: CreateApiKey): ApiKey {
    const name = input.name.trim();
    if (name.length === 0 || name.length > API_KEY_NAME_MAX_LENGTH) {
      throw new ApiKeyInvalidError(
        `name must contain between 1 and ${API_KEY_NAME_MAX_LENGTH} characters`,
      );
    }
    const scopes = [...new Set(input.scopes)];
    if (
      scopes.length === 0 ||
      scopes.some((scope) => !scope || scope.length > API_KEY_SCOPE_MAX_LENGTH)
    ) {
      throw new ApiKeyInvalidError('scopes must list at least one scope');
    }
    const expiresAt = input.expiresAt ?? null;
    if (expiresAt !== null && expiresAt <= input.now) {
      throw new ApiKeyInvalidError('expiresAt must be in the future');
    }
    return new ApiKey({
      id: input.id,
      name,
      prefix: input.prefix,
      hash: input.hash,
      scopes,
      createdAt: input.now,
      expiresAt,
      lastUsedAt: null,
      revokedAt: null,
    });
  }

  static restore(state: ApiKeyState): ApiKey {
    return new ApiKey({ ...state, scopes: [...state.scopes] });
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

  // Not revoked: an expired key stays active in the list, it is only refused (isUsableAt).
  get isActive(): boolean {
    return this.state.revokedAt === null;
  }

  isUsableAt(now: Date): boolean {
    return this.isActive && (this.state.expiresAt === null || now < this.state.expiresAt);
  }

  // Only the scopes explicitly stored: no absent scope ever means "every scope" (ADR-013 § 8).
  allows(scope: string): boolean {
    return this.state.scopes.includes(scope);
  }

  toState(): ApiKeyState {
    return { ...this.state, scopes: [...this.state.scopes] };
  }
}
