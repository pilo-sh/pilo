import { asc, eq, or, sql } from 'drizzle-orm';
import {
  type DatabaseExecutor,
  uniqueViolationConstraint,
  setTenantContext,
} from '@pilo/database';
import type { ProductRepository } from '../application/catalog.types.js';
import type { ProductRevision } from '../domain/product-revision.js';
import type { Product } from '../domain/product.js';
import { CATALOG_CONSTRAINTS } from './catalog.constants.js';
import { toProduct } from './catalog.mapping.js';
import {
  catalogProductRevisions,
  catalogProducts,
  purchases,
  subscriptions,
} from './catalog.schema.js';

export class PostgresProductRepository implements ProductRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async list(): Promise<Product[]> {
    const rows = await this.db
      .select()
      .from(catalogProducts)
      .orderBy(asc(catalogProducts.createdAt));
    return rows.map(toProduct);
  }

  async findByKey(key: string): Promise<Product | null> {
    const [row] = await this.db.select().from(catalogProducts).where(eq(catalogProducts.key, key));
    return row ? toProduct(row) : null;
  }

  async findById(id: string): Promise<Product | null> {
    const [row] = await this.db.select().from(catalogProducts).where(eq(catalogProducts.id, id));
    return row ? toProduct(row) : null;
  }

  async insert(product: Product, firstRevision: ProductRevision): Promise<'saved' | 'key_taken'> {
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(catalogProducts).values(product.toState());
        await tx.insert(catalogProductRevisions).values(firstRevision.toState());
      });
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === CATALOG_CONSTRAINTS.uniqueProductKey) {
        return 'key_taken';
      }
      throw error;
    }
  }

  async save(product: Product): Promise<void> {
    const { id, ...state } = product.toState();
    await this.db.update(catalogProducts).set(state).where(eq(catalogProducts.id, id));
  }

  // Reads subscriptions and purchases of every organization: an explicit admin operation, on
  // the pool (never inside an organization's transaction, whose context it would replace).
  isSold(productId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await setTenantContext(tx, { crossTenant: true });
      // Scheduled changes count too: they will reference the product at the end of a period.
      const [subscription] = await tx
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(
          or(
            eq(subscriptions.productId, productId),
            sql`${subscriptions.pendingChange}->>'productId' = ${productId}`,
          ),
        )
        .limit(1);
      const [purchase] = await tx
        .select({ id: purchases.id })
        .from(purchases)
        .where(eq(purchases.productId, productId))
        .limit(1);
      return Boolean(subscription ?? purchase);
    });
  }

  async delete(productId: string): Promise<void> {
    await this.db.delete(catalogProducts).where(eq(catalogProducts.id, productId));
  }
}
