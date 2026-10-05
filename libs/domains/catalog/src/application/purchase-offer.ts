import { generateId } from '@pilo-platform/ids';
import { oneTimeAllocations } from '../domain/allocations.js';
import { PURCHASE_ID_PREFIX } from '../domain/catalog.constants.js';
import { OrganizationNotFoundError } from '../domain/errors.js';
import { Purchase } from '../domain/purchase.js';
import type { CommerceEngine } from './commerce-engine.js';
import { sellableOffer } from './sellable-offer.js';
import type {
  Clock,
  CommerceStore,
  OfferRepository,
  OfferRevisionRepository,
  OrganizationDirectory,
  PriceRepository,
  PurchaseView,
  SubscribeInput,
} from './catalog.types.js';

// Admin: records a one-time purchase (no payment): entitlements without end and one-time
// allocations, no subscription. A SINGLE group still allows one active offer.
export class PurchaseOffer {
  constructor(
    private readonly deps: {
      offers: OfferRepository;
      revisions: OfferRevisionRepository;
      prices: PriceRepository;
      store: CommerceStore;
      engine: CommerceEngine;
      organizations: OrganizationDirectory;
      clock?: Clock;
    },
  ) {}

  async execute(input: SubscribeInput): Promise<PurchaseView> {
    if (!(await this.deps.organizations.membership(input.organizationId, ''))) {
      throw new OrganizationNotFoundError();
    }
    const { offer, revision, price } = await sellableOffer(this.deps, {
      ...input,
      priceType: 'one_time',
    });
    const now = this.deps.clock?.() ?? new Date();
    const purchase = Purchase.complete({
      id: generateId(PURCHASE_ID_PREFIX),
      organizationId: input.organizationId,
      offerId: offer.id,
      revisionId: revision.id,
      priceId: price.id,
      quantity: input.quantity ?? 1,
      now,
    });
    return this.deps.store.forOrganization(input.organizationId, async (commerce) => {
      const reader = this.deps.engine.reader(commerce);
      await this.deps.engine.sync(commerce, reader, now);
      await this.deps.engine.assertGroupAvailable(commerce, reader, offer);
      await commerce.insertPurchase(purchase);
      await commerce.grant(
        { organizationId: input.organizationId, purchaseId: purchase.id },
        oneTimeAllocations({
          ownerId: purchase.id,
          definitions: revision.allocations,
          quantity: purchase.quantity,
          at: now,
          reason: 'purchase',
        }),
        now,
      );
      return this.deps.engine.purchaseView(reader, purchase);
    });
  }
}
