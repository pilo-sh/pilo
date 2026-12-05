import { ProductNotFoundError } from '../domain/errors.js';
import type {
  Clock,
  CommerceStore,
  PriceRepository,
  ProductCustomersView,
  ProductRepository,
  ProductRevisionRepository,
} from './catalog.types.js';

// Admin: who holds a product now, across organizations (#218): live subscriptions and completed
// purchases by price, customers by revision, and the subscriptions already scheduled to move to
// each revision. Every revision and price of the product is listed, held or not.
export class GetProductCustomers {
  constructor(
    private readonly products: ProductRepository,
    private readonly revisions: ProductRevisionRepository,
    private readonly prices: PriceRepository,
    private readonly store: CommerceStore,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { productKey: string }): Promise<ProductCustomersView> {
    const product = await this.products.findByKey(input.productKey);
    if (!product) {
      throw new ProductNotFoundError();
    }
    const [revisions, prices, counts] = await Promise.all([
      this.revisions.listForProduct(product.id),
      this.prices.listForProduct(product.id),
      this.store.productCustomerCounts(product.id, this.clock()),
    ]);
    const organizations = new Map(
      counts.organizationsByRevision.map((row) => [row.revisionId, row.organizations]),
    );
    const scheduled = new Map(
      counts.scheduledByRevision.map((row) => [row.revisionId, row.subscriptions]),
    );
    function sum(
      kind: 'subscription' | 'purchase',
      key: 'revisionId' | 'priceId',
      id: string,
      field: 'count' | 'quantity' = 'count',
    ): number {
      return counts.holdings
        .filter((row) => row.kind === kind && row[key] === id)
        .reduce((total, row) => total + row[field], 0);
    }
    return {
      product,
      organizations: counts.organizations,
      revisions: revisions.map((revision) => ({
        revision,
        subscriptions: sum('subscription', 'revisionId', revision.id),
        purchases: sum('purchase', 'revisionId', revision.id),
        organizations: organizations.get(revision.id) ?? 0,
        scheduledSubscriptions: scheduled.get(revision.id) ?? 0,
      })),
      prices: prices.map((price) => ({
        price,
        subscriptions: sum('subscription', 'priceId', price.id),
        purchases: sum('purchase', 'priceId', price.id),
        quantity:
          sum('subscription', 'priceId', price.id, 'quantity') +
          sum('purchase', 'priceId', price.id, 'quantity'),
      })),
    };
  }
}
