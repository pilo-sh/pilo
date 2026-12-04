import { GroupAlreadyActiveError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import type {
  BillingSale,
  Clock,
  CommerceStore,
  ProductRepository,
  ProductRevisionRepository,
  PriceRepository,
} from './catalog.types.js';

// Whether an organization may buy this price now, and what it would buy: the product's current
// revision and the price as the catalog declares them. Billing keeps the answer as the
// sale's snapshot, so a later catalog change never alters what was sold.
export class PrepareBillingSale {
  constructor(
    private readonly deps: {
      products: ProductRepository;
      revisions: ProductRevisionRepository;
      prices: PriceRepository;
      store: CommerceStore;
      engine: CommerceEngine;
      clock?: Clock;
    },
  ) {}

  // viaLink: the sale starts from a checkout link, the only way to buy a private product.
  async execute(input: {
    organizationId: string;
    priceId: string;
    viaLink?: boolean;
  }): Promise<BillingSale> {
    const { products, revisions, prices, store, engine } = this.deps;
    const price = await prices.findById(input.priceId);
    if (!price) {
      return { sellable: false, reason: 'PRICE_NOT_FOUND' };
    }
    const product = await products.findById(price.productId);
    const revision = product
      ? await revisions.findByNumber(product.id, product.currentRevision)
      : null;
    if (!product?.active || !price.active || !revision) {
      return { sellable: false, reason: 'NOT_SELLABLE' };
    }
    if (product.isPrivate && !input.viaLink) {
      return { sellable: false, reason: 'PRIVATE' };
    }
    const now = this.deps.clock?.() ?? new Date();
    let trialDays = price.trialDays;
    try {
      await store.forOrganization(input.organizationId, async (commerce) => {
        const reader = engine.reader(commerce);
        await engine.sync(commerce, reader, now);
        // A paid subscription replaces the group's free default product.
        const replaceable =
          price.type === 'recurring'
            ? await engine.replaceableDefault(commerce, reader, product)
            : null;
        await engine.assertGroupAvailable(commerce, reader, product, replaceable?.id);
        // One trial per organization and product: a former subscriber starts paid.
        if (
          trialDays !== null &&
          (await commerce.subscriptions()).some(
            (subscription) => subscription.productId === product.id,
          )
        ) {
          trialDays = null;
        }
      });
    } catch (error) {
      if (error instanceof GroupAlreadyActiveError) {
        return { sellable: false, reason: 'GROUP_ALREADY_ACTIVE' };
      }
      throw error;
    }
    const state = price.toState();
    return {
      sellable: true,
      productId: product.id,
      productName: product.name,
      revisionId: revision.id,
      priceId: price.id,
      type: state.type,
      amount: state.amount,
      currency: state.currency,
      interval: state.interval,
      intervalCount: state.intervalCount,
      trialDays,
    };
  }
}
