import { DAY_IN_MS } from '../domain/catalog.constants.js';
import { SalesExportTooLargeError } from '../domain/errors.js';
import type { Purchase } from '../domain/purchase.js';
import { CatalogReader } from './catalog-reader.js';
import {
  SALES_EXPORT_MAX_ROWS,
  SALES_LIST_LIMITS,
  SALES_ORGANIZATION_SEARCH_LIMIT,
  SALES_RECENT_DAYS,
} from './catalog.constants.js';
import type {
  CatalogLookups,
  Clock,
  CommerceStore,
  CustomerDirectory,
  ListSalesPurchasesInput,
  SalesPurchasePage,
  SalesPurchaseView,
  SalesScope,
} from './catalog.types.js';
import type { CommerceEngine } from './commerce-engine.js';

// Admin: every purchase of the instance, newest first, a page at a time, with counts per status
// for the same product and search, or all of them at once for an export (#217). A purchase
// billing recorded (paid through the provider) carries its checkout as reference: its money is
// refunded at the provider, not here.
export class ListSalesPurchases {
  constructor(
    private readonly store: CommerceStore,
    private readonly lookups: CatalogLookups,
    private readonly engine: CommerceEngine,
    private readonly customers: CustomerDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ListSalesPurchasesInput): Promise<SalesPurchasePage> {
    const limit = Math.min(input.limit ?? SALES_LIST_LIMITS.default, SALES_LIST_LIMITS.max);
    const scope = await this.scope(input);
    if (!scope) {
      return { items: [], next: null, counts: { completed: 0, refunded: 0, purchasedRecently: 0 } };
    }
    const [purchases, counts] = await Promise.all([
      this.store.salesPurchases({
        ...scope,
        status: input.status,
        before: input.before,
        limit: limit + 1,
      }),
      this.store.salesPurchaseCounts(
        scope,
        new Date(this.clock().getTime() - SALES_RECENT_DAYS * DAY_IN_MS),
      ),
    ]);
    const page = purchases.slice(0, limit);
    return {
      items: await this.views(page),
      next: purchases.length > limit ? (page.at(-1)?.id ?? null) : null,
      counts,
    };
  }

  // Every purchase the filters keep, newest first; refused beyond SALES_EXPORT_MAX_ROWS rather
  // than cut short.
  async export(
    input: Omit<ListSalesPurchasesInput, 'before' | 'limit'>,
  ): Promise<SalesPurchaseView[]> {
    const scope = await this.scope(input);
    if (!scope) {
      return [];
    }
    const purchases = await this.store.salesPurchases({
      ...scope,
      status: input.status,
      limit: SALES_EXPORT_MAX_ROWS + 1,
    });
    if (purchases.length > SALES_EXPORT_MAX_ROWS) {
      throw new SalesExportTooLargeError(SALES_EXPORT_MAX_ROWS);
    }
    return this.views(purchases);
  }

  // The scope of the input; null when it names an unknown product.
  private async scope(input: ListSalesPurchasesInput): Promise<SalesScope | null> {
    const scope: SalesScope = { from: input.from, to: input.to };
    if (input.productKey) {
      const product = await this.lookups.products.findByKey(input.productKey);
      if (!product) {
        return null;
      }
      scope.productId = product.id;
    }
    const query = input.query?.trim();
    if (query) {
      scope.organizationIds = await this.customers.search(query, SALES_ORGANIZATION_SEARCH_LIMIT);
    }
    return scope;
  }

  private async views(purchases: Purchase[]): Promise<SalesPurchaseView[]> {
    const labels = new Map(
      (await this.customers.labels(purchases.map((one) => one.organizationId))).map((label) => [
        label.id,
        label,
      ]),
    );
    const reader = new CatalogReader(this.lookups);
    return Promise.all(
      purchases.map(async (purchase) => ({
        ...(await this.engine.purchaseView(reader, purchase)),
        organization: labels.get(purchase.organizationId) ?? {
          id: purchase.organizationId,
          name: null,
          ownerEmail: null,
          logoUrl: null,
        },
        management: purchase.reference === null ? ('AUTONOMOUS' as const) : ('BILLING' as const),
      })),
    );
  }
}
