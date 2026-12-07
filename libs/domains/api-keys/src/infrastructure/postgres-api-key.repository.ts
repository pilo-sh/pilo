import { and, desc, eq, isNull, lt, or } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { ApiKeyRepository } from '../application/api-keys.types.js';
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

  async findByHash(hash: string): Promise<ApiKey | null> {
    const [row] = await this.db.select().from(apiKeys).where(eq(apiKeys.hash, hash));
    return row ? toDomain(row) : null;
  }

  async list(): Promise<ApiKey[]> {
    const rows = await this.db.select().from(apiKeys).orderBy(desc(apiKeys.createdAt));
    return rows.map(toDomain);
  }

  async update(apiKey: ApiKey): Promise<void> {
    const { id, name, revokedAt } = apiKey.toState();
    await this.db.update(apiKeys).set({ name, revokedAt }).where(eq(apiKeys.id, id));
  }

  async touchLastUsed(id: string, now: Date, staleBefore: Date): Promise<void> {
    await this.db
      .update(apiKeys)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(apiKeys.id, id),
          or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, staleBefore)),
        ),
      );
  }
}
