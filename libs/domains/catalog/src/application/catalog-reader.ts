import { OfferNotFoundError, PriceNotFoundError, RevisionNotFoundError } from '../domain/errors.js';
import type { OfferRevision } from '../domain/offer-revision.js';
import type { Offer } from '../domain/offer.js';
import type { Price } from '../domain/price.js';
import type { OfferRepository, OfferRevisionRepository, PriceRepository } from './catalog.types.js';

// Reads catalog objects referenced by subscriptions and purchases, memoized for one use case.
export class CatalogReader {
  private readonly offers = new Map<string, Promise<Offer | null>>();
  private readonly revisions = new Map<string, Promise<OfferRevision | null>>();
  private readonly prices = new Map<string, Promise<Price | null>>();

  constructor(
    private readonly offerRepository: OfferRepository,
    private readonly revisionRepository: OfferRevisionRepository,
    private readonly priceRepository: PriceRepository,
  ) {}

  async offer(id: string): Promise<Offer> {
    if (!this.offers.has(id)) {
      this.offers.set(id, this.offerRepository.findById(id));
    }
    const offer = await this.offers.get(id);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    return offer;
  }

  async revision(id: string): Promise<OfferRevision> {
    if (!this.revisions.has(id)) {
      this.revisions.set(id, this.revisionRepository.findById(id));
    }
    const revision = await this.revisions.get(id);
    if (!revision) {
      throw new RevisionNotFoundError();
    }
    return revision;
  }

  async price(id: string): Promise<Price> {
    if (!this.prices.has(id)) {
      this.prices.set(id, this.priceRepository.findById(id));
    }
    const price = await this.prices.get(id);
    if (!price) {
      throw new PriceNotFoundError();
    }
    return price;
  }
}
