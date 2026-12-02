import { OrganizationNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import { sellableProduct } from './sellable-product.js';
import type {
  Clock,
  CommerceStore,
  ProductRepository,
  ProductRevisionRepository,
  OrganizationDirectory,
  PriceRepository,
  SubscribeInput,
  SubscriptionView,
} from './catalog.types.js';

// Admin: subscribes an organization to a product at a recurring price (no payment). In a SINGLE
// group, an organization holds one active product: change it instead.
export class Subscribe {
  constructor(
    private readonly deps: {
      products: ProductRepository;
      revisions: ProductRevisionRepository;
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
    const { revision, price } = await sellableProduct(this.deps, {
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
