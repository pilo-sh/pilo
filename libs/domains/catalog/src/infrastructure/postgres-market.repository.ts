import { asc, eq } from 'drizzle-orm';
import { type DatabaseExecutor, uniqueViolationConstraint } from '@pilo-platform/database';
import type { MarketRepository } from '../application/catalog.types.js';
import type { Market } from '../domain/market.js';
import { CATALOG_CONSTRAINTS } from './catalog.constants.js';
import { toMarket } from './catalog.mapping.js';
import { catalogMarkets } from './catalog.schema.js';

export class PostgresMarketRepository implements MarketRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async list(): Promise<Market[]> {
    const rows = await this.db.select().from(catalogMarkets).orderBy(asc(catalogMarkets.key));
    return rows.map(toMarket);
  }

  async findByKey(key: string): Promise<Market | null> {
    const [row] = await this.db.select().from(catalogMarkets).where(eq(catalogMarkets.key, key));
    return row ? toMarket(row) : null;
  }

  async findById(id: string): Promise<Market | null> {
    const [row] = await this.db.select().from(catalogMarkets).where(eq(catalogMarkets.id, id));
    return row ? toMarket(row) : null;
  }

  async insert(market: Market): Promise<'saved' | 'key_taken'> {
    try {
      await this.db.insert(catalogMarkets).values(market.toState());
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === CATALOG_CONSTRAINTS.uniqueMarketKey) {
        return 'key_taken';
      }
      throw error;
    }
  }

  async save(market: Market): Promise<void> {
    const { id, ...state } = market.toState();
    await this.db.update(catalogMarkets).set(state).where(eq(catalogMarkets.id, id));
  }
}
