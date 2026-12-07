import { ApiKey } from '../domain/api-key.js';
import type {
  DataScopeDirectory,
  ApiKeyRepository,
  ApiKeySecrets,
  GeneratedSecret,
} from './api-keys.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).
export class InMemoryApiKeys implements ApiKeyRepository {
  readonly rows = new Map<string, ReturnType<ApiKey['toState']>>();

  // Every key belongs to this application, as on a self-hosted instance.
  constructor(readonly applicationId = 'app_00000000000000000000000000') {}

  async insert(apiKey: ApiKey) {
    this.rows.set(apiKey.id, apiKey.toState());
  }

  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? ApiKey.restore(row) : null;
  }

  async findByHash(hash: string) {
    const row = [...this.rows.values()].find((candidate) => candidate.hash === hash);
    return row ? { apiKey: ApiKey.restore(row), applicationId: this.applicationId } : null;
  }

  async list() {
    return [...this.rows.values()].map((row) => ApiKey.restore(row));
  }

  async update(apiKey: ApiKey) {
    this.rows.set(apiKey.id, apiKey.toState());
  }

  async touchLastUsed(id: string, _applicationId: string, now: Date, staleBefore: Date) {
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

// The instance's collections for the application tests: usable or deprecated, by key. Records
// every lookup of the collections.
export class FakeDataScopes implements DataScopeDirectory {
  readonly lookups: string[][] = [];

  constructor(private readonly collections: Record<string, 'usable' | 'deprecated'> = {}) {}

  private static collectionOf(scope: string): string | undefined {
    return /^data\.([a-z][a-z0-9-]{0,40})\.(read|write)$/.exec(scope)?.[1];
  }

  isDataScope(scope: string): boolean {
    return FakeDataScopes.collectionOf(scope) !== undefined;
  }

  async unusable(dataScopes: readonly string[]): Promise<string[]> {
    this.lookups.push([...dataScopes]);
    return dataScopes.filter(
      (scope) => this.collections[FakeDataScopes.collectionOf(scope) ?? ''] !== 'usable',
    );
  }
}
