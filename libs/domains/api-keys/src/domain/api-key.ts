import { API_KEY_NAME_MAX_LENGTH, API_KEY_SCOPE_MAX_LENGTH } from './api-keys.constants.js';
import type { ApiKeyChange, ApiKeyState, CreateApiKey } from './api-keys.types.js';
import { ApiKeyInvalidError, ApiKeyRevokedError } from './errors.js';

function validName(input: string): string {
  const name = input.trim();
  if (name.length === 0 || name.length > API_KEY_NAME_MAX_LENGTH) {
    throw new ApiKeyInvalidError(
      `name must contain between 1 and ${API_KEY_NAME_MAX_LENGTH} characters`,
    );
  }
  return name;
}

function validScopes(input: readonly string[]): string[] {
  const scopes = [...new Set(input)];
  if (
    scopes.length === 0 ||
    scopes.some((scope) => !scope || scope.length > API_KEY_SCOPE_MAX_LENGTH)
  ) {
    throw new ApiKeyInvalidError('scopes must list at least one scope');
  }
  return scopes;
}

// A credential of the instance's runtime API, created, changed and revoked through the admin API.
// It holds the runtime scopes it names (ADR-013 § 8) and may expire. Revoked and expired keys are
// kept for audit and never accepted again.
export class ApiKey {
  private constructor(private state: ApiKeyState) {}

  static create(input: CreateApiKey): ApiKey {
    const name = validName(input.name);
    const scopes = validScopes(input.scopes);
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

  // Renames the key or replaces its scopes, its secret unchanged: the next request it authenticates
  // holds the new scopes. A revoked key stays as it was revoked.
  change(change: ApiKeyChange): void {
    if (!this.isActive) {
      throw new ApiKeyRevokedError(this.state.id);
    }
    this.state = {
      ...this.state,
      ...(change.name === undefined ? {} : { name: validName(change.name) }),
      ...(change.scopes === undefined ? {} : { scopes: validScopes(change.scopes) }),
    };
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
