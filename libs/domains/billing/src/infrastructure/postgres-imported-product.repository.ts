import { and, asc, eq } from 'drizzle-orm';
import { type Database, withoutApplication } from '@pilo/database';
import type { ImportedProductRepository } from '../application/billing.types.js';
import type { ImportedProductState } from '../domain/billing.types.js';
import { billingImportedProducts } from './billing.schema.js';

export class PostgresImportedProductRepository implements ImportedProductRepository {
  constructor(private readonly db: Database) {}

  async find(
    providerConfigurationId: string,
    externalProductId: string,
  ): Promise<ImportedProductState | null> {
    const [row] = await this.db
      .select()
      .from(billingImportedProducts)
      .where(
        and(
          eq(billingImportedProducts.providerConfigurationId, providerConfigurationId),
          eq(billingImportedProducts.externalProductId, externalProductId),
        ),
      );
    return row ? withoutApplication(row) : null;
  }

  async list(providerConfigurationId: string): Promise<ImportedProductState[]> {
    const rows = await this.db
      .select()
      .from(billingImportedProducts)
      .where(eq(billingImportedProducts.providerConfigurationId, providerConfigurationId))
      .orderBy(
        asc(billingImportedProducts.createdAt),
        asc(billingImportedProducts.externalProductId),
      );
    return rows.map((row) => withoutApplication(row));
  }

  // The first import of a provider product wins: a concurrent one reads the row it stored.
  async claim(product: ImportedProductState): Promise<ImportedProductState> {
    await this.db.insert(billingImportedProducts).values(product).onConflictDoNothing();
    return (await this.find(product.providerConfigurationId, product.externalProductId)) ?? product;
  }

  async delete(providerConfigurationId: string, externalProductId: string): Promise<void> {
    await this.db
      .delete(billingImportedProducts)
      .where(
        and(
          eq(billingImportedProducts.providerConfigurationId, providerConfigurationId),
          eq(billingImportedProducts.externalProductId, externalProductId),
        ),
      );
  }
}
