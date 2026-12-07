import { withoutApplication } from '@pilo/database';
import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { PriceMappingRepository } from '../application/billing.types.js';
import { PriceMapping } from '../domain/price-mapping.js';
import { billingPriceMappings } from './billing.schema.js';

export class PostgresPriceMappingRepository implements PriceMappingRepository {
  constructor(private readonly db: Database) {}

  async list(providerConfigurationId: string): Promise<PriceMapping[]> {
    const rows = await this.db
      .select()
      .from(billingPriceMappings)
      .where(eq(billingPriceMappings.providerConfigurationId, providerConfigurationId))
      .orderBy(asc(billingPriceMappings.createdAt));
    return rows.map((row) => PriceMapping.restore(withoutApplication(row)));
  }

  async find(
    catalogPriceId: string,
    providerConfigurationId: string,
  ): Promise<PriceMapping | null> {
    const [row] = await this.db
      .select()
      .from(billingPriceMappings)
      .where(
        and(
          eq(billingPriceMappings.catalogPriceId, catalogPriceId),
          eq(billingPriceMappings.providerConfigurationId, providerConfigurationId),
        ),
      );
    return row ? PriceMapping.restore(withoutApplication(row)) : null;
  }

  async findByExternal(
    providerConfigurationId: string,
    externalPriceId: string,
  ): Promise<PriceMapping[]> {
    const rows = await this.db
      .select()
      .from(billingPriceMappings)
      .where(
        and(
          eq(billingPriceMappings.providerConfigurationId, providerConfigurationId),
          eq(billingPriceMappings.externalPriceId, externalPriceId),
        ),
      )
      .orderBy(asc(billingPriceMappings.createdAt));
    return rows.map((row) => PriceMapping.restore(withoutApplication(row)));
  }

  async put(mapping: PriceMapping): Promise<void> {
    const state = mapping.toState();
    await this.db
      .insert(billingPriceMappings)
      .values(state)
      .onConflictDoUpdate({
        target: [billingPriceMappings.catalogPriceId, billingPriceMappings.providerConfigurationId],
        set: { externalPriceId: state.externalPriceId, createdAt: state.createdAt },
      });
  }

  async delete(catalogPriceId: string, providerConfigurationId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(billingPriceMappings)
      .where(
        and(
          eq(billingPriceMappings.catalogPriceId, catalogPriceId),
          eq(billingPriceMappings.providerConfigurationId, providerConfigurationId),
        ),
      )
      .returning({ id: billingPriceMappings.catalogPriceId });
    return deleted.length > 0;
  }
}
