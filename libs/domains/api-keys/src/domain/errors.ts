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

// The admin credential creating a key may not delegate every scope it asked for (ADR-013 § 4).
export class ApiKeyScopeNotGrantableError extends Error {
  constructor(readonly scopes: readonly string[]) {
    super(`These scopes cannot be delegated by this credential: ${scopes.join(', ')}`);
    this.name = 'ApiKeyScopeNotGrantableError';
  }
}
