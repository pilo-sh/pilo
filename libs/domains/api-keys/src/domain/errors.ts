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
