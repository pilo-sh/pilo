import {
  MarketNotFoundError,
  OfferGroupNotFoundError,
  OfferNotFoundError,
  PriceNotFoundError,
  RevisionNotFoundError,
} from '../domain/errors.js';
import type { Market } from '../domain/market.js';
import type { OfferGroup } from '../domain/offer-group.js';
import type { OfferRevision } from '../domain/offer-revision.js';
import type { Offer } from '../domain/offer.js';
import type { Price } from '../domain/price.js';
import type {
  MarketRepository,
  OfferGroupRepository,
  OfferRepository,
  OfferRevisionRepository,
  PriceRepository,
  PriceView,
} from './catalog.types.js';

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
  private readonly offers = new Map<string, Promise<Offer | null>>();
  private readonly revisions = new Map<string, Promise<OfferRevision | null>>();
  private readonly prices = new Map<string, Promise<Price | null>>();
  private readonly groups = new Map<string, Promise<OfferGroup | null>>();
  private readonly markets = new Map<string, Promise<Market | null>>();

  constructor(
    private readonly repositories: {
      offers: OfferRepository;
      revisions: OfferRevisionRepository;
      prices: PriceRepository;
      groups: OfferGroupRepository;
      markets: MarketRepository;
    },
  ) {}

  async offer(id: string): Promise<Offer> {
    const offer = await memoized(this.offers, id, () => this.repositories.offers.findById(id));
    if (!offer) {
      throw new OfferNotFoundError();
    }
    return offer;
  }

  async revision(id: string): Promise<OfferRevision> {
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

  async group(id: string): Promise<OfferGroup> {
    const group = await memoized(this.groups, id, () => this.repositories.groups.findById(id));
    if (!group) {
      throw new OfferGroupNotFoundError();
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
