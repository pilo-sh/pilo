import { ADMIN_KEY_GRANT_ID_MAX_LENGTH, ADMIN_KEY_NAME_MAX_LENGTH } from './admins.constants.js';
import type { AdminKeyOrigin, AdminKeyState, CreateAdminKeyState } from './admins.types.js';
import { AdminKeyInvalidError } from './errors.js';

// A bearer credential of the admin API for one application (ADR-024), created by one of its admins
// from the console, or made by the operator for one of them and one authorization (ADR-030). It holds the admin scopes it was created with, may expire, and is revoked on
// its own. Revoked and expired keys are kept for the audit and never accepted again. What it may
// use at a request is its scopes within its creator's role then: the guard's decision, not the
// key's.
export class AdminKey {
  private constructor(private state: AdminKeyState) {}

  static create(input: CreateAdminKeyState): AdminKey {
    const name = input.name.trim();
    if (name.length === 0 || name.length > ADMIN_KEY_NAME_MAX_LENGTH) {
      throw new AdminKeyInvalidError(
        `name must contain between 1 and ${ADMIN_KEY_NAME_MAX_LENGTH} characters`,
      );
    }
    const scopes = [...new Set(input.scopes)];
    if (scopes.length === 0 || scopes.some((scope) => scope === '')) {
      throw new AdminKeyInvalidError('scopes must list at least one scope');
    }
    const grantId = input.grant?.grantId ?? null;
    if (grantId !== null && (grantId === '' || grantId.length > ADMIN_KEY_GRANT_ID_MAX_LENGTH)) {
      throw new AdminKeyInvalidError(
        `grantId must contain between 1 and ${ADMIN_KEY_GRANT_ID_MAX_LENGTH} characters`,
      );
    }
    const expiresAt = input.expiresAt ?? null;
    if (expiresAt !== null && expiresAt <= input.now) {
      throw new AdminKeyInvalidError('expiresAt must be in the future');
    }
    return new AdminKey({
      id: input.id,
      name,
      prefix: input.prefix,
      hash: input.hash,
      scopes,
      createdBy: input.createdBy,
      createdAt: input.now,
      expiresAt,
      lastUsedAt: null,
      revokedAt: null,
      origin: grantId === null ? 'console' : 'operator',
      grantId,
    });
  }

  static restore(state: AdminKeyState): AdminKey {
    return new AdminKey({ ...state, scopes: [...state.scopes] });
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

  get origin(): AdminKeyOrigin {
    return this.state.origin;
  }

  get createdBy(): string | null {
    return this.state.createdBy;
  }

  // Not revoked: an expired key stays listed, it is only refused (isUsableAt).
  get isActive(): boolean {
    return this.state.revokedAt === null;
  }

  isUsableAt(now: Date): boolean {
    return this.isActive && (this.state.expiresAt === null || now < this.state.expiresAt);
  }

  // Its own scopes within those given, in its own order: what it may use under a role holding
  // `allowed`. Only scopes explicitly stored: no absent scope ever means "every scope".
  scopesWithin(allowed: readonly string[]): string[] {
    return this.state.scopes.filter((scope) => allowed.includes(scope));
  }

  toState(): AdminKeyState {
    return { ...this.state, scopes: [...this.state.scopes] };
  }
}
