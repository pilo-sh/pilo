import { OrganizationNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import { sellableOffer } from './sellable-offer.js';
import type {
  Clock,
  CommerceStore,
  OfferRepository,
  OfferRevisionRepository,
  OrganizationDirectory,
  PriceRepository,
  SubscribeInput,
  SubscriptionView,
} from './catalog.types.js';

// Admin: subscribes an organization to an offer at a recurring price (no payment). In a SINGLE
// group, an organization holds one active offer: change it instead.
export class Subscribe {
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

  async execute(input: SubscribeInput): Promise<SubscriptionView> {
    if (!(await this.deps.organizations.membership(input.organizationId, ''))) {
      throw new OrganizationNotFoundError();
    }
    const { revision, price } = await sellableOffer(this.deps, {
      ...input,
      priceType: 'recurring',
    });
    const now = this.deps.clock?.() ?? new Date();
    return this.deps.store.forOrganization(input.organizationId, async (commerce) => {
      const reader = this.deps.engine.reader(commerce);
      await this.deps.engine.sync(commerce, reader, now);
      const subscription = await this.deps.engine.start(commerce, reader, {
        organizationId: input.organizationId,
        revision,
        price,
        quantity: input.quantity ?? 1,
        now,
      });
      return this.deps.engine.subscriptionView(reader, subscription);
    });
  }
}
