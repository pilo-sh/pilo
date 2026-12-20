import type { Checkout } from '../domain/checkout.js';
import { SalesExportTooLargeError } from '../domain/errors.js';
import {
  SALES_CHECKOUT_LIST_LIMITS,
  SALES_EXPORT_MAX_ROWS,
  SALES_ORGANIZATION_SEARCH_LIMIT,
} from './billing.constants.js';
import type {
  CheckoutSalesScope,
  CustomerDirectory,
  ListSalesCheckoutsInput,
  SalesCheckoutPage,
  SalesCheckoutView,
  SalesStore,
} from './billing.types.js';

// Admin: every checkout of the instance, newest first, a page at a time, with counts per status
// for the same search, or all of them at once for an export (#217). Only billing knows
// checkouts: an unpaid, failed or expired one never reaches the catalog.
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
    const scope = await this.scope(input);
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
    return {
      items: await this.views(page),
      next: checkouts.length > limit ? (page.at(-1)?.toState().id ?? null) : null,
      counts,
    };
  }

  // Every checkout the filters keep, newest first; refused beyond SALES_EXPORT_MAX_ROWS rather
  // than cut short.
  async export(
    input: Omit<ListSalesCheckoutsInput, 'before' | 'limit'>,
  ): Promise<SalesCheckoutView[]> {
    const checkouts = await this.store.salesCheckouts({
      ...(await this.scope(input)),
      status: input.status,
      limit: SALES_EXPORT_MAX_ROWS + 1,
    });
    if (checkouts.length > SALES_EXPORT_MAX_ROWS) {
      throw new SalesExportTooLargeError(SALES_EXPORT_MAX_ROWS);
    }
    return this.views(checkouts);
  }

  private async scope(input: ListSalesCheckoutsInput): Promise<CheckoutSalesScope> {
    const scope: CheckoutSalesScope = { from: input.from, to: input.to };
    const query = input.query?.trim();
    if (query) {
      scope.organizationIds = await this.customers.search(query, SALES_ORGANIZATION_SEARCH_LIMIT);
    }
    return scope;
  }

  private async views(checkouts: Checkout[]): Promise<SalesCheckoutView[]> {
    const labels = new Map(
      (
        await this.customers.labels([
          ...new Set(checkouts.map((one) => one.toState().organizationId)),
        ])
      ).map((label) => [label.id, label]),
    );
    return checkouts.map((checkout) => {
      const { organizationId } = checkout.toState();
      return {
        checkout,
        organization: labels.get(organizationId) ?? {
          id: organizationId,
          name: null,
          ownerEmail: null,
          logoUrl: null,
        },
      };
    });
  }
}
