import { and, desc, eq, isNull, lt, or } from 'drizzle-orm';
import { type Database, runInApplication, withTenantContext } from '@pilo/database';
import type { ApiKeyRepository, PresentedApiKey } from '../application/api-keys.types.js';
import { ApiKey } from '../domain/api-key.js';
import { apiKeys } from './api-keys.schema.js';
import type { ApiKeyRow } from './api-keys.types.js';

// The application a key belongs to stays in persistence (#324): the domain never sees it.
function toDomain({ applicationId: _applicationId, ...state }: ApiKeyRow): ApiKey {
  return ApiKey.restore(state);
}

export class PostgresApiKeyRepository implements ApiKeyRepository {
  constructor(private readonly db: Database) {}

  async insert(apiKey: ApiKey): Promise<void> {
    await this.db.insert(apiKeys).values(apiKey.toState());
  }

  async findById(id: string): Promise<ApiKey | null> {
    const [row] = await this.db.select().from(apiKeys).where(eq(apiKeys.id, id));
    return row ? toDomain(row) : null;
  }

  // The presented hash opens its own row, whatever the application (api_keys_presented policy).
  async findByHash(hash: string): Promise<PresentedApiKey | null> {
    const [row] = await withTenantContext(this.db, { tokenHash: hash }, (tx) =>
      tx.select().from(apiKeys).where(eq(apiKeys.hash, hash)),
    );
    return row ? { apiKey: toDomain(row), applicationId: row.applicationId } : null;
  }

  async list(): Promise<ApiKey[]> {
    const rows = await this.db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt));
    return rows.map(toDomain);
  }

  async update(apiKey: ApiKey): Promise<void> {
    const { id, name, scopes, revokedAt } = apiKey.toState();
    await this.db.update(apiKeys).set({ name, scopes, revokedAt }).where(eq(apiKeys.id, id));
  }

  async touchLastUsed(
    id: string,
    applicationId: string,
    now: Date,
    staleBefore: Date,
  ): Promise<void> {
    // Awaited inside the scope: a query builder returned unawaited runs once the scope is gone,
    // outside any application, and row-level security then lets it update nothing (#452).
    await runInApplication(applicationId, async () => {
      await this.db
        .update(apiKeys)
        .set({ lastUsedAt: now })
        .where(
          and(
            eq(apiKeys.id, id),
            or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, staleBefore)),
          ),
        );
    });
  }
}
