import { and, asc, eq } from 'drizzle-orm';
import type { DatabaseExecutor } from '@pilo/database';
import type { ProductRevisionRepository } from '../application/catalog.types.js';
import type { EntitlementType } from '../domain/catalog.types.js';
import type { ProductRevision } from '../domain/product-revision.js';
import type { Product } from '../domain/product.js';
import { toRevision } from './catalog.mapping.js';
import { catalogProductRevisions, catalogProducts } from './catalog.schema.js';

export class PostgresProductRevisionRepository implements ProductRevisionRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async findById(id: string): Promise<ProductRevision | null> {
    const [row] = await this.db
      .select()
      .from(catalogProductRevisions)
      .where(eq(catalogProductRevisions.id, id));
    return row ? toRevision(row) : null;
  }

  async findByNumber(productId: string, number: number): Promise<ProductRevision | null> {
    const [row] = await this.db
      .select()
      .from(catalogProductRevisions)
      .where(
        and(
          eq(catalogProductRevisions.productId, productId),
          eq(catalogProductRevisions.number, number),
        ),
      );
    return row ? toRevision(row) : null;
  }

  async listForProduct(productId: string): Promise<ProductRevision[]> {
    const rows = await this.db
      .select()
      .from(catalogProductRevisions)
      .where(eq(catalogProductRevisions.productId, productId))
      .orderBy(asc(catalogProductRevisions.number));
    return rows.map(toRevision);
  }

  async publish(product: Product, revision: ProductRevision): Promise<void> {
    const { id, ...state } = product.toState();
    await this.db.transaction(async (tx) => {
      await tx.insert(catalogProductRevisions).values(revision.toState());
      await tx.update(catalogProducts).set(state).where(eq(catalogProducts.id, id));
    });
  }

  async entitlementTypes(): Promise<Map<string, EntitlementType>> {
    const rows = await this.db
      .select({ entitlements: catalogProductRevisions.entitlements })
      .from(catalogProductRevisions);
    return new Map(
      rows.flatMap((row) => row.entitlements.map((grant) => [grant.key, grant.type] as const)),
    );
  }
}
