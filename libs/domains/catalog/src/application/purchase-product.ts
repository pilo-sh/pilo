import { generateId } from '@pilo/ids';
import { oneTimeAllocations } from '../domain/allocations.js';
import { PURCHASE_ID_PREFIX } from '../domain/catalog.constants.js';
import { OrganizationNotFoundError } from '../domain/errors.js';
import { Purchase } from '../domain/purchase.js';
import type { CommerceEngine } from './commerce-engine.js';
import { sellableProduct } from './sellable-product.js';
import type {
  Clock,
  CommerceStore,
  ProductRepository,
  ProductRevisionRepository,
  OrganizationDirectory,
  PriceRepository,
  PurchaseView,
  SubscribeInput,
} from './catalog.types.js';

// Admin: records a one-time purchase (no payment): entitlements without end and one-time
// allocations, no subscription. A SINGLE group still allows one active product.
export class PurchaseProduct {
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

  async execute(input: SubscribeInput): Promise<PurchaseView> {
    if (!(await this.deps.organizations.membership(input.organizationId, ''))) {
      throw new OrganizationNotFoundError();
    }
    const { product, revision, price } = await sellableProduct(this.deps, {
      ...input,
      priceType: 'one_time',
    });
    const now = this.deps.clock?.() ?? new Date();
    const purchase = Purchase.complete({
      id: generateId(PURCHASE_ID_PREFIX),
      organizationId: input.organizationId,
      productId: product.id,
      revisionId: revision.id,
      priceId: price.id,
      quantity: input.quantity ?? 1,
      now,
    });
    return this.deps.store.forOrganization(input.organizationId, async (commerce) => {
      const reader = this.deps.engine.reader(commerce);
      await this.deps.engine.sync(commerce, reader, now);
      await this.deps.engine.assertGroupAvailable(commerce, reader, product);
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
