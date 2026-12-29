export class ApiKeyInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiKeyInvalidError';
  }
}

export class ApiKeyNotFoundError extends Error {
  constructor(readonly apiKeyId: string) {
    super('API key not found');
    this.name = 'ApiKeyNotFoundError';
  }
}

// A requested data scope names a collection that does not exist or is deprecated (ADR-014 § 5):
// refused like any unknown runtime scope.
export class ApiKeyScopeUnknownError extends Error {
  constructor(readonly scopes: readonly string[]) {
    super(`These scopes name no usable collection: ${scopes.join(', ')}`);
    this.name = 'ApiKeyScopeUnknownError';
  }
}

// The admin credential creating a key may not delegate every scope it asked for (ADR-013 § 4).
export class ApiKeyScopeNotGrantableError extends Error {
  constructor(readonly scopes: readonly string[]) {
    super(`These scopes cannot be delegated by this credential: ${scopes.join(', ')}`);
    this.name = 'ApiKeyScopeNotGrantableError';
  }
}

// A revoked key is kept for audit as it was: it never changes again.
export class ApiKeyRevokedError extends Error {
  constructor(readonly apiKeyId: string) {
    super('A revoked API key cannot change');
    this.name = 'ApiKeyRevokedError';
  }
}
