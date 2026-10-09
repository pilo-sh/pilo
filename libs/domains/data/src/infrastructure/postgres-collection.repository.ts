import { asc, and, count, eq, sql } from 'drizzle-orm';
import type { Database } from '@pilo-platform/database';
import type { CollectionRepository } from '../application/data.types.js';
import type { Collection } from '../domain/collection.js';
import { COLLECTIONS_LOCK_NAME } from './data.constants.js';
import { toCollection, toCollectionRow } from './data.mapping.js';
import { appCollections } from './data.schema.js';

export class PostgresCollectionRepository implements CollectionRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<Collection[]> {
    return (await this.db.select().from(appCollections).orderBy(asc(appCollections.key))).map(
      toCollection,
    );
  }

  async findByKey(key: string): Promise<Collection | null> {
    const [row] = await this.db.select().from(appCollections).where(eq(appCollections.key, key));
    return row ? toCollection(row) : null;
  }

  // Creations are serialized, so two of them never both pass the limit.
  insert(collection: Collection, limit: number): Promise<'saved' | 'key_taken' | 'limit_reached'> {
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${COLLECTIONS_LOCK_NAME}, 0))`,
      );
      const [held] = await tx.select({ total: count() }).from(appCollections);
      if ((held?.total ?? 0) >= limit) {
        return 'limit_reached';
      }
      const inserted = await tx
        .insert(appCollections)
        .values(toCollectionRow(collection))
        .onConflictDoNothing()
        .returning({ key: appCollections.key });
      return inserted.length > 0 ? 'saved' : 'key_taken';
    });
  }

  async save(collection: Collection, expectedVersion: number): Promise<'saved' | 'conflict'> {
    const { key, createdAt: _createdAt, ...state } = toCollectionRow(collection);
    const saved = await this.db
      .update(appCollections)
      .set(state)
      .where(and(eq(appCollections.key, key), eq(appCollections.version, expectedVersion)))
      .returning({ key: appCollections.key });
    return saved.length > 0 ? 'saved' : 'conflict';
  }
}
