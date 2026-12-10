import { withoutApplication } from '@pilo/database';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Database } from '@pilo/database';
import type { PriceMappingRepository } from '../application/billing.types.js';
import type { ProviderPriceTaxBehavior } from '../domain/billing.types.js';
import { PriceMapping } from '../domain/price-mapping.js';
import { billingPriceMappings, billingRetiredPriceMappings } from './billing.schema.js';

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

  // The current mappings first, then the ones a later mapping replaced, latest first.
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
    const retired = await this.db
      .select()
      .from(billingRetiredPriceMappings)
      .where(
        and(
          eq(billingRetiredPriceMappings.providerConfigurationId, providerConfigurationId),
          eq(billingRetiredPriceMappings.externalPriceId, externalPriceId),
        ),
      )
      .orderBy(desc(billingRetiredPriceMappings.retiredAt));
    return [
      ...rows.map((row) => PriceMapping.restore(withoutApplication(row))),
      ...retired.map((row) =>
        PriceMapping.restore({
          catalogPriceId: row.catalogPriceId,
          providerConfigurationId: row.providerConfigurationId,
          externalPriceId: row.externalPriceId,
          origin: row.origin,
          taxBehavior: null,
          createdAt: row.retiredAt,
        }),
      ),
    ];
  }

  // The provider price it replaces, when another one, is kept as a retired mapping, in the
  // same transaction.
  async put(mapping: PriceMapping): Promise<void> {
    const state = mapping.toState();
    await this.db.transaction(async (tx) => {
      const [replaced] = await tx
        .select()
        .from(billingPriceMappings)
        .where(
          and(
            eq(billingPriceMappings.catalogPriceId, state.catalogPriceId),
            eq(billingPriceMappings.providerConfigurationId, state.providerConfigurationId),
          ),
        )
        .for('update');
      if (replaced && replaced.externalPriceId !== state.externalPriceId) {
        await tx
          .insert(billingRetiredPriceMappings)
          .values({
            providerConfigurationId: replaced.providerConfigurationId,
            externalPriceId: replaced.externalPriceId,
            catalogPriceId: replaced.catalogPriceId,
            origin: replaced.origin,
            retiredAt: state.createdAt,
          })
          .onConflictDoNothing();
      }
      await tx
        .insert(billingPriceMappings)
        .values(state)
        .onConflictDoUpdate({
          target: [
            billingPriceMappings.catalogPriceId,
            billingPriceMappings.providerConfigurationId,
          ],
          set: {
            externalPriceId: state.externalPriceId,
            origin: state.origin,
            taxBehavior: state.taxBehavior,
            createdAt: state.createdAt,
          },
        });
    });
  }

  async saveTaxBehavior(
    catalogPriceId: string,
    providerConfigurationId: string,
    taxBehavior: ProviderPriceTaxBehavior,
  ): Promise<void> {
    await this.db
      .update(billingPriceMappings)
      .set({ taxBehavior })
      .where(
        and(
          eq(billingPriceMappings.catalogPriceId, catalogPriceId),
          eq(billingPriceMappings.providerConfigurationId, providerConfigurationId),
        ),
      );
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
