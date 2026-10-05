import { asc, eq } from 'drizzle-orm';
import { type DatabaseExecutor, uniqueViolationConstraint } from '@pilo-platform/database';
import type { OfferGroupRepository } from '../application/catalog.types.js';
import type { OfferGroup } from '../domain/offer-group.js';
import { CATALOG_CONSTRAINTS } from './catalog.constants.js';
import { toGroup } from './catalog.mapping.js';
import { catalogOfferGroups, catalogOffers } from './catalog.schema.js';

export class PostgresOfferGroupRepository implements OfferGroupRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async list(): Promise<OfferGroup[]> {
    const rows = await this.db
      .select()
      .from(catalogOfferGroups)
      .orderBy(asc(catalogOfferGroups.createdAt));
    return rows.map(toGroup);
  }

  async findByKey(key: string): Promise<OfferGroup | null> {
    const [row] = await this.db
      .select()
      .from(catalogOfferGroups)
      .where(eq(catalogOfferGroups.key, key));
    return row ? toGroup(row) : null;
  }

  async findById(id: string): Promise<OfferGroup | null> {
    const [row] = await this.db
      .select()
      .from(catalogOfferGroups)
      .where(eq(catalogOfferGroups.id, id));
    return row ? toGroup(row) : null;
  }

  async insert(group: OfferGroup): Promise<'saved' | 'key_taken'> {
    try {
      await this.db.insert(catalogOfferGroups).values(group.toState());
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === CATALOG_CONSTRAINTS.uniqueGroupKey) {
        return 'key_taken';
      }
      throw error;
    }
  }

  async save(group: OfferGroup): Promise<void> {
    const { id, ...state } = group.toState();
    await this.db.update(catalogOfferGroups).set(state).where(eq(catalogOfferGroups.id, id));
  }

  async hasOffers(groupId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: catalogOffers.id })
      .from(catalogOffers)
      .where(eq(catalogOffers.groupId, groupId))
      .limit(1);
    return rows.length > 0;
  }

  async delete(groupId: string): Promise<void> {
    await this.db.delete(catalogOfferGroups).where(eq(catalogOfferGroups.id, groupId));
  }
}
