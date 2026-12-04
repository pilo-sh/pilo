import {
  SALES_CHECKOUT_LIST_LIMITS,
  SALES_ORGANIZATION_SEARCH_LIMIT,
} from './billing.constants.js';
import type {
  CheckoutSalesScope,
  CustomerDirectory,
  ListSalesCheckoutsInput,
  SalesCheckoutPage,
  SalesStore,
} from './billing.types.js';

// Admin: every checkout of the instance, newest first, a page at a time, with counts per status
// for the same search. Only billing knows checkouts: an unpaid, failed or expired one never
// reaches the catalog.
export class ListSalesCheckouts {
  constructor(
    private readonly store: SalesStore,
    private readonly customers: CustomerDirectory,
  ) {}

  async execute(input: ListSalesCheckoutsInput): Promise<SalesCheckoutPage> {
    const limit = Math.min(
      input.limit ?? SALES_CHECKOUT_LIST_LIMITS.default,
      SALES_CHECKOUT_LIST_LIMITS.max,
    );
    const scope: CheckoutSalesScope = { from: input.from, to: input.to };
    const query = input.query?.trim();
    if (query) {
      scope.organizationIds = await this.customers.search(query, SALES_ORGANIZATION_SEARCH_LIMIT);
    }
    const [checkouts, counts] = await Promise.all([
      this.store.salesCheckouts({
        ...scope,
        status: input.status,
        before: input.before,
        limit: limit + 1,
      }),
      this.store.salesCheckoutCounts(scope),
    ]);
    const page = checkouts.slice(0, limit);
    const labels = new Map(
      (
        await this.customers.labels([...new Set(page.map((one) => one.toState().organizationId))])
      ).map((label) => [label.id, label]),
    );
    return {
      items: page.map((checkout) => {
        const { organizationId } = checkout.toState();
        return {
          checkout,
          organization: labels.get(organizationId) ?? {
            id: organizationId,
            name: null,
            ownerEmail: null,
          },
        };
      }),
      next: checkouts.length > limit ? (page.at(-1)?.toState().id ?? null) : null,
      counts,
    };
  }
}
