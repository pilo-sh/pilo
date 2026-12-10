import { and, asc, eq, isNull } from 'drizzle-orm';
import { type Database, withoutApplication } from '@pilo/database';
import type { ProductTaxCodeRepository } from '../application/billing.types.js';
import type { BillingProviderName, ProductTaxCodeState } from '../domain/billing.types.js';
import { billingProductTaxCodes } from './billing.schema.js';

export class PostgresProductTaxCodeRepository implements ProductTaxCodeRepository {
  constructor(private readonly db: Database) {}

  async list(provider: BillingProviderName): Promise<ProductTaxCodeState[]> {
    const rows = await this.db
      .select()
      .from(billingProductTaxCodes)
      .where(eq(billingProductTaxCodes.provider, provider))
      .orderBy(asc(billingProductTaxCodes.catalogProductId));
    return rows.map((row) => withoutApplication(row));
  }

  async find(
    provider: BillingProviderName,
    catalogProductId: string | null,
  ): Promise<ProductTaxCodeState | null> {
    const [row] = await this.db
      .select()
      .from(billingProductTaxCodes)
      .where(scope(provider, catalogProductId));
    return row ? withoutApplication(row) : null;
  }

  // One code per provider and product (or default): the existing row keeps its id.
  async put(code: ProductTaxCodeState): Promise<void> {
    await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(billingProductTaxCodes)
        .set({ taxCode: code.taxCode, updatedAt: code.updatedAt })
        .where(scope(code.provider, code.catalogProductId))
        .returning({ id: billingProductTaxCodes.id });
      if (updated.length === 0) {
        await tx.insert(billingProductTaxCodes).values(code);
      }
    });
  }

  async delete(provider: BillingProviderName, catalogProductId: string | null): Promise<void> {
    await this.db.delete(billingProductTaxCodes).where(scope(provider, catalogProductId));
  }
}

function scope(provider: BillingProviderName, catalogProductId: string | null) {
  return and(
    eq(billingProductTaxCodes.provider, provider),
    catalogProductId === null
      ? isNull(billingProductTaxCodes.catalogProductId)
      : eq(billingProductTaxCodes.catalogProductId, catalogProductId),
  );
}
