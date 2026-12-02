import { asc, eq } from 'drizzle-orm';
import { type DatabaseExecutor, uniqueViolationConstraint } from '@pilo/database';
import type { ProductGroupRepository } from '../application/catalog.types.js';
import type { ProductGroup } from '../domain/product-group.js';
import { CATALOG_CONSTRAINTS } from './catalog.constants.js';
import { toGroup } from './catalog.mapping.js';
import { catalogProductGroups, catalogProducts } from './catalog.schema.js';

export class PostgresProductGroupRepository implements ProductGroupRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async list(): Promise<ProductGroup[]> {
    const rows = await this.db
      .select()
      .from(catalogProductGroups)
      .orderBy(asc(catalogProductGroups.createdAt));
    return rows.map(toGroup);
  }

  async findByKey(key: string): Promise<ProductGroup | null> {
    const [row] = await this.db
      .select()
      .from(catalogProductGroups)
      .where(eq(catalogProductGroups.key, key));
    return row ? toGroup(row) : null;
  }

  async findById(id: string): Promise<ProductGroup | null> {
    const [row] = await this.db
      .select()
      .from(catalogProductGroups)
      .where(eq(catalogProductGroups.id, id));
    return row ? toGroup(row) : null;
  }

  async insert(group: ProductGroup): Promise<'saved' | 'key_taken'> {
    try {
      await this.db.insert(catalogProductGroups).values(group.toState());
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === CATALOG_CONSTRAINTS.uniqueGroupKey) {
        return 'key_taken';
      }
      throw error;
    }
  }

  async save(group: ProductGroup): Promise<void> {
    const { id, ...state } = group.toState();
    await this.db.update(catalogProductGroups).set(state).where(eq(catalogProductGroups.id, id));
  }

  async hasProducts(groupId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: catalogProducts.id })
      .from(catalogProducts)
      .where(eq(catalogProducts.groupId, groupId))
      .limit(1);
    return rows.length > 0;
  }

  async delete(groupId: string): Promise<void> {
    await this.db.delete(catalogProductGroups).where(eq(catalogProductGroups.id, groupId));
  }
}
