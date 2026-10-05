import { asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { UsageSourceRepository } from '../application/usage.types.js';
import type { UsageSource } from '../domain/usage-source.js';
import { toSource } from './usage.mapping.js';
import { usageSources } from './usage.schema.js';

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
}
