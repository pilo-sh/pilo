import { ApiKey } from '../domain/api-key.js';
import type { ApiKeyRepository, ApiKeySecrets, GeneratedSecret } from './api-keys.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).
export class InMemoryApiKeys implements ApiKeyRepository {
  readonly rows = new Map<string, ReturnType<ApiKey['toState']>>();

  async insert(apiKey: ApiKey) {
    this.rows.set(apiKey.id, apiKey.toState());
  }

  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? ApiKey.restore(row) : null;
  }

  async findByHash(hash: string) {
    const row = [...this.rows.values()].find((candidate) => candidate.hash === hash);
    return row ? ApiKey.restore(row) : null;
  }

  async list() {
    return [...this.rows.values()].map((row) => ApiKey.restore(row));
  }

  async update(apiKey: ApiKey) {
    this.rows.set(apiKey.id, apiKey.toState());
  }

  async touchLastUsed(id: string, now: Date, staleBefore: Date) {
    const row = this.rows.get(id);
    if (row && (row.lastUsedAt === null || row.lastUsedAt < staleBefore)) {
      this.rows.set(id, { ...row, lastUsedAt: now });
    }
  }
}

export class FakeApiKeySecrets implements ApiKeySecrets {
  private sequence = 0;

  generate(): GeneratedSecret {
    this.sequence += 1;
    const secret = `sk_secret${this.sequence}`;
    return { secret, prefix: secret.slice(0, 8), hash: this.hash(secret) };
  }

  hash(secret: string): string {
    return `hash(${secret})`;
  }
}
