import { DAY_IN_MS } from '../domain/catalog.constants.js';
import { SalesExportTooLargeError } from '../domain/errors.js';
import type { Subscription } from '../domain/subscription.js';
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
  ListSalesSubscriptionsInput,
  PaymentHealth,
  SalesSubscriptionPage,
  SalesSubscriptionView,
  SubscriptionDiscounts,
  SubscriptionSalesFilter,
} from './catalog.types.js';
import type { CommerceEngine } from './commerce-engine.js';

// Admin: every subscription of the instance, newest first, a page at a time, with counts per
// status for the same product and search, or all of them at once for an export (#217). Past due
// and discounts come from billing, organization names from the organizations domain (apps/api
// bridges).
export class ListSalesSubscriptions {
  constructor(
    private readonly store: CommerceStore,
    private readonly lookups: CatalogLookups,
    private readonly engine: CommerceEngine,
    private readonly customers: CustomerDirectory,
    private readonly payments: PaymentHealth,
    private readonly discounts: SubscriptionDiscounts,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ListSalesSubscriptionsInput): Promise<SalesSubscriptionPage> {
    const now = this.clock();
    const limit = Math.min(input.limit ?? SALES_LIST_LIMITS.default, SALES_LIST_LIMITS.max);
    const scoped = await this.filter(input, now);
    if (!scoped) {
      return {
        items: [],
        next: null,
        counts: { trialing: 0, active: 0, past_due: 0, ending: 0, ended: 0, endedRecently: 0 },
      };
    }
    const [subscriptions, counts] = await Promise.all([
      this.store.salesSubscriptions({
        ...scoped.filter,
        status: input.status,
        before: input.before,
        limit: limit + 1,
      }),
      this.store.salesSubscriptionCounts(
        scoped.filter,
        new Date(now.getTime() - SALES_RECENT_DAYS * DAY_IN_MS),
      ),
    ]);
    const page = subscriptions.slice(0, limit);
    return {
      items: await this.views(page, scoped.pastDue, now),
      next: subscriptions.length > limit ? (page.at(-1)?.id ?? null) : null,
      counts,
    };
  }

  // Every subscription the filters keep, newest first; refused beyond SALES_EXPORT_MAX_ROWS
  // rather than cut short.
  async export(
    input: Omit<ListSalesSubscriptionsInput, 'before' | 'limit'>,
  ): Promise<SalesSubscriptionView[]> {
    const now = this.clock();
    const scoped = await this.filter(input, now);
    if (!scoped) {
      return [];
    }
    const subscriptions = await this.store.salesSubscriptions({
      ...scoped.filter,
      status: input.status,
      limit: SALES_EXPORT_MAX_ROWS + 1,
    });
    if (subscriptions.length > SALES_EXPORT_MAX_ROWS) {
      throw new SalesExportTooLargeError(SALES_EXPORT_MAX_ROWS);
    }
    return this.views(subscriptions, scoped.pastDue, now);
  }

  // The filter of the input; null when it names an unknown product.
  private async filter(
    input: ListSalesSubscriptionsInput,
    now: Date,
  ): Promise<{ filter: SubscriptionSalesFilter; pastDue: Map<string, Date | null> } | null> {
    const pastDue = new Map(
      (await this.payments.pastDue()).map((entry) => [entry.subscriptionId, entry.graceEndsAt]),
    );
    const filter: SubscriptionSalesFilter = {
      pastDueIds: [...pastDue.keys()],
      now,
      from: input.from,
      to: input.to,
    };
    if (input.productKey) {
      const product = await this.lookups.products.findByKey(input.productKey);
      if (!product) {
        return null;
      }
      filter.productId = product.id;
    }
    const query = input.query?.trim();
    if (query) {
      filter.organizationIds = await this.customers.search(query, SALES_ORGANIZATION_SEARCH_LIMIT);
    }
    return { filter, pastDue };
  }

  private async views(
    subscriptions: Subscription[],
    pastDue: Map<string, Date | null>,
    now: Date,
  ): Promise<SalesSubscriptionView[]> {
    const labels = new Map(
      (await this.customers.labels(subscriptions.map((one) => one.organizationId))).map((label) => [
        label.id,
        label,
      ]),
    );
    const discounts = new Map(
      (await this.discounts.discountsOf(subscriptions.map((one) => one.id))).map(
        ({ subscriptionId, mrr: _mrr, ...discount }) => [subscriptionId, discount],
      ),
    );
    const reader = new CatalogReader(this.lookups);
    return Promise.all(
      subscriptions.map(async (subscription) => {
        const ended =
          !subscription.isLive || (subscription.endsAt !== null && subscription.endsAt <= now);
        const status = ended
          ? 'ended'
          : pastDue.has(subscription.id)
            ? 'past_due'
            : subscription.endsAt
              ? 'ending'
              : subscription.inTrialAt(now)
                ? 'trialing'
                : 'active';
        return {
          ...(await this.engine.subscriptionView(reader, subscription)),
          status,
          organization: labels.get(subscription.organizationId) ?? {
            id: subscription.organizationId,
            name: null,
            ownerEmail: null,
            logoUrl: null,
          },
          renewsAt:
            status === 'active' || status === 'trialing' || status === 'past_due'
              ? await this.engine.nextRenewal(reader, subscription, now)
              : null,
          graceEndsAt: pastDue.get(subscription.id) ?? null,
          discount: discounts.get(subscription.id) ?? null,
        } as const;
      }),
    );
  }
}
