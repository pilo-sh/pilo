import { asc, eq } from 'drizzle-orm';
import type { DatabaseExecutor } from '@pilo/database';
import type { PriceRepository } from '../application/catalog.types.js';
import type { Price } from '../domain/price.js';
import { toPrice } from './catalog.mapping.js';
import { catalogPrices } from './catalog.schema.js';

export class PostgresPriceRepository implements PriceRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async findById(id: string): Promise<Price | null> {
    const [row] = await this.db.select().from(catalogPrices).where(eq(catalogPrices.id, id));
    return row ? toPrice(row) : null;
  }

  async listForProduct(productId: string): Promise<Price[]> {
    const rows = await this.db
      .select()
      .from(catalogPrices)
      .where(eq(catalogPrices.productId, productId))
      .orderBy(asc(catalogPrices.createdAt));
    return rows.map(toPrice);
  }

  async insert(price: Price): Promise<void> {
    await this.db.insert(catalogPrices).values(price.toState());
  }

  async save(price: Price): Promise<void> {
    // Only what may change: the amount and the cadence never do.
    const { id, active, trialDays, metadata, updatedAt } = price.toState();
    await this.db
      .update(catalogPrices)
      .set({ active, trialDays, metadata, updatedAt })
      .where(eq(catalogPrices.id, id));
  }
}
