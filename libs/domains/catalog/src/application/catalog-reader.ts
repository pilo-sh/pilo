import {
  MarketNotFoundError,
  ProductGroupNotFoundError,
  ProductNotFoundError,
  PriceNotFoundError,
  RevisionNotFoundError,
} from '../domain/errors.js';
import type { Market } from '../domain/market.js';
import type { ProductGroup } from '../domain/product-group.js';
import type { ProductRevision } from '../domain/product-revision.js';
import type { Product } from '../domain/product.js';
import type { Price } from '../domain/price.js';
import type { CatalogLookups, PriceView } from './catalog.types.js';

function memoized<T>(
  cache: Map<string, Promise<T | null>>,
  id: string,
  load: () => Promise<T | null>,
) {
  if (!cache.has(id)) {
    cache.set(id, load());
  }
  return cache.get(id)!;
}

// Reads catalog objects referenced by subscriptions and purchases, memoized for one use case.
export class CatalogReader {
  private readonly products = new Map<string, Promise<Product | null>>();
  private readonly revisions = new Map<string, Promise<ProductRevision | null>>();
  private readonly prices = new Map<string, Promise<Price | null>>();
  private readonly groups = new Map<string, Promise<ProductGroup | null>>();
  private readonly markets = new Map<string, Promise<Market | null>>();

  constructor(private readonly repositories: CatalogLookups) {}

  async product(id: string): Promise<Product> {
    const product = await memoized(this.products, id, () =>
      this.repositories.products.findById(id),
    );
    if (!product) {
      throw new ProductNotFoundError();
    }
    return product;
  }

  async revision(id: string): Promise<ProductRevision> {
    const revision = await memoized(this.revisions, id, () =>
      this.repositories.revisions.findById(id),
    );
    if (!revision) {
      throw new RevisionNotFoundError();
    }
    return revision;
  }

  async price(id: string): Promise<Price> {
    const price = await memoized(this.prices, id, () => this.repositories.prices.findById(id));
    if (!price) {
      throw new PriceNotFoundError();
    }
    return price;
  }

  async group(id: string): Promise<ProductGroup> {
    const group = await memoized(this.groups, id, () => this.repositories.groups.findById(id));
    if (!group) {
      throw new ProductGroupNotFoundError();
    }
    return group;
  }

  async market(id: string): Promise<Market> {
    const market = await memoized(this.markets, id, () => this.repositories.markets.findById(id));
    if (!market) {
      throw new MarketNotFoundError();
    }
    return market;
  }

  async priceView(priceOrId: Price | string): Promise<PriceView> {
    const price = typeof priceOrId === 'string' ? await this.price(priceOrId) : priceOrId;
    return { price, market: price.marketId ? await this.market(price.marketId) : null };
  }
}
