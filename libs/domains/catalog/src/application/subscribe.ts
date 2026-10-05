import { OrganizationNotFoundError, PlanAlreadyActiveError } from '../domain/errors.js';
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

// Admin: subscribes an organization to an offer at a recurring price (no payment). A plan
// is subscribed once: change it instead.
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
    const reader = this.deps.engine.reader();
    return this.deps.store.forOrganization(input.organizationId, async (commerce) => {
      await this.deps.engine.sync(commerce, reader, now);
      const { subscription, result } = await this.deps.engine.start(commerce, reader, {
        organizationId: input.organizationId,
        revision,
        price,
        quantity: input.quantity ?? 1,
        now,
      });
      if (result === 'plan_exists') {
        throw new PlanAlreadyActiveError();
      }
      return this.deps.engine.subscriptionView(reader, subscription);
    });
  }
}
