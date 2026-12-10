import { and, asc, eq } from 'drizzle-orm';
import { type Database, withoutApplication } from '@pilo/database';
import type { ProviderProductRepository } from '../application/billing.types.js';
import type { ProviderProductState } from '../domain/billing.types.js';
import { billingProviderProducts } from './billing.schema.js';

export class PostgresProviderProductRepository implements ProviderProductRepository {
  constructor(private readonly db: Database) {}

  async find(
    catalogProductId: string,
    providerConfigurationId: string,
  ): Promise<ProviderProductState | null> {
    const [row] = await this.db
      .select()
      .from(billingProviderProducts)
      .where(
        and(
          eq(billingProviderProducts.catalogProductId, catalogProductId),
          eq(billingProviderProducts.providerConfigurationId, providerConfigurationId),
        ),
      );
    return row ? withoutApplication(row) : null;
  }

  async list(providerConfigurationId?: string): Promise<ProviderProductState[]> {
    const rows = await this.db
      .select()
      .from(billingProviderProducts)
      .where(
        providerConfigurationId === undefined
          ? undefined
          : eq(billingProviderProducts.providerConfigurationId, providerConfigurationId),
      )
      .orderBy(asc(billingProviderProducts.createdAt));
    return rows.map((row) => withoutApplication(row));
  }

  async listForProduct(catalogProductId: string): Promise<ProviderProductState[]> {
    const rows = await this.db
      .select()
      .from(billingProviderProducts)
      .where(eq(billingProviderProducts.catalogProductId, catalogProductId))
      .orderBy(asc(billingProviderProducts.createdAt));
    return rows.map((row) => withoutApplication(row));
  }

  async put(product: ProviderProductState): Promise<void> {
    await this.db
      .insert(billingProviderProducts)
      .values(product)
      .onConflictDoUpdate({
        target: [
          billingProviderProducts.catalogProductId,
          billingProviderProducts.providerConfigurationId,
        ],
        set: { externalProductId: product.externalProductId, updatedAt: product.updatedAt },
      });
  }
}
