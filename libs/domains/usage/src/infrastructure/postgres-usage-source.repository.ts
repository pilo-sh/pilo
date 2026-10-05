import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { UsageSourceRepository } from '../application/usage.types.js';
import type { UsageSource } from '../domain/usage-source.js';
import type { SourceCredentialState } from '../domain/usage.types.js';
import { toSource } from './usage.mapping.js';
import { usageSourceCredentials, usageSources } from './usage.schema.js';

export class PostgresUsageSourceRepository implements UsageSourceRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<UsageSource[]> {
    return (await this.db.select().from(usageSources).orderBy(asc(usageSources.key))).map(toSource);
  }

  async findByKey(key: string): Promise<UsageSource | null> {
    const [row] = await this.db.select().from(usageSources).where(eq(usageSources.key, key));
    return row ? toSource(row) : null;
  }

  async insert(source: UsageSource): Promise<'saved' | 'key_taken'> {
    const inserted = await this.db
      .insert(usageSources)
      .values(source.toState())
      .onConflictDoNothing()
      .returning({ key: usageSources.key });
    return inserted.length > 0 ? 'saved' : 'key_taken';
  }

  async save(source: UsageSource): Promise<void> {
    const { key, ...state } = source.toState();
    await this.db.update(usageSources).set(state).where(eq(usageSources.key, key));
  }

  credentials(sourceKey?: string): Promise<SourceCredentialState[]> {
    return this.db
      .select()
      .from(usageSourceCredentials)
      .where(sourceKey === undefined ? undefined : eq(usageSourceCredentials.sourceKey, sourceKey))
      .orderBy(asc(usageSourceCredentials.createdAt), asc(usageSourceCredentials.apiKeyId));
  }

  async findByCredential(apiKeyId: string): Promise<UsageSource | null> {
    const [row] = await this.db
      .select({ source: usageSources })
      .from(usageSourceCredentials)
      .innerJoin(usageSources, eq(usageSources.key, usageSourceCredentials.sourceKey))
      .where(eq(usageSourceCredentials.apiKeyId, apiKeyId));
    return row ? toSource(row.source) : null;
  }

  async link(credential: SourceCredentialState): Promise<'linked' | 'taken'> {
    await this.db.insert(usageSourceCredentials).values(credential).onConflictDoNothing();
    const [row] = await this.db
      .select({ sourceKey: usageSourceCredentials.sourceKey })
      .from(usageSourceCredentials)
      .where(eq(usageSourceCredentials.apiKeyId, credential.apiKeyId));
    return row?.sourceKey === credential.sourceKey ? 'linked' : 'taken';
  }

  async unlink(sourceKey: string, apiKeyId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(usageSourceCredentials)
      .where(
        and(
          eq(usageSourceCredentials.sourceKey, sourceKey),
          eq(usageSourceCredentials.apiKeyId, apiKeyId),
        ),
      )
      .returning({ apiKeyId: usageSourceCredentials.apiKeyId });
    return deleted.length > 0;
  }
}
