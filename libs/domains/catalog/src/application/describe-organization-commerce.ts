import { pageSlice, type PageRequest, type PageSlice } from '@pilo/pagination';
import type { AllocationState } from '../domain/catalog.types.js';
import { OrganizationNotFoundError } from '../domain/errors.js';
import type { CommerceEngine } from './commerce-engine.js';
import type {
  AdminCommerceView,
  Clock,
  CommerceStore,
  OrganizationCommerce,
  OrganizationDirectory,
  PurchaseView,
  SubscriptionDiscounts,
  SubscriptionProviders,
  SubscriptionView,
} from './catalog.types.js';

// Admin: an organization's entitlements, subscriptions (with their MRR, payment provider and
// discount), purchases and current allocations.
export class DescribeOrganizationCommerce {
  constructor(
    private readonly store: CommerceStore,
    private readonly engine: CommerceEngine,
    private readonly organizations: OrganizationDirectory,
    private readonly providers: SubscriptionProviders,
    private readonly discounts: SubscriptionDiscounts,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { organizationId: string }): Promise<AdminCommerceView> {
    if (!(await this.organizations.membership(input.organizationId, ''))) {
      throw new OrganizationNotFoundError();
    }
    const view = await this.store.forOrganization(input.organizationId, (commerce) =>
      this.engine.describe(
        commerce,
        this.engine.reader(commerce),
        input.organizationId,
        this.clock(),
      ),
    );
    // Read once the catalog's transaction is over.
    const providers = new Map(
      (await this.providers.providersOf(input.organizationId)).map((line) => [
        line.subscriptionId,
        line.provider,
      ]),
    );
    // Billing knows the discount and the MRR after it.
    const discounts = new Map(
      (
        await this.discounts.discountsOf(
          view.subscriptions
            .filter((subscription) => subscription.subscription.isBillingManaged)
            .map((subscription) => subscription.subscription.toState().id),
        )
      ).map(({ subscriptionId, mrr, ...discount }) => [subscriptionId, { mrr, discount }]),
    );
    return Object.assign(view, {
      subscriptions: view.subscriptions.map((subscription) => {
        const { id, quantity, status } = subscription.subscription.toState();
        const paid = subscription.subscription.isBillingManaged;
        const amount = subscription.price.price.monthlyAmount(quantity);
        const discounted = paid ? discounts.get(id) : undefined;
        return Object.assign(subscription, {
          mrr:
            paid && status !== 'ended' && amount !== null
              ? (discounted?.mrr ?? {
                  currency: subscription.price.price.toState().currency,
                  amount,
                })
              : null,
          provider: paid ? (providers.get(id) ?? null) : null,
          discount: discounted?.discount ?? null,
        });
      }),
    });
  }

  // The lists of the runtime API, one page each. Like `execute`, each read first brings the
  // organization's commerce up to date; the page is then read in the query, and only its rows
  // are described.

  // Live subscriptions, oldest first.
  subscriptionsPage(
    organizationId: string,
    page: PageRequest,
  ): Promise<PageSlice<SubscriptionView>> {
    return this.upToDate(organizationId, async (commerce) => {
      const reader = this.engine.reader(commerce);
      const slice = pageSlice(await commerce.liveSubscriptionsPage(page), page);
      return {
        items: await Promise.all(
          slice.items.map((subscription) => this.engine.subscriptionView(reader, subscription)),
        ),
        next: slice.next,
      };
    });
  }

  // Purchases, oldest first.
  purchasesPage(organizationId: string, page: PageRequest): Promise<PageSlice<PurchaseView>> {
    return this.upToDate(organizationId, async (commerce) => {
      const reader = this.engine.reader(commerce);
      const slice = pageSlice(await commerce.purchasesPage(page), page);
      return {
        items: await Promise.all(
          slice.items.map((purchase) => this.engine.purchaseView(reader, purchase)),
        ),
        next: slice.next,
      };
    });
  }

  // Allocations in force now, by period then by age.
  allocationsPage(organizationId: string, page: PageRequest): Promise<PageSlice<AllocationState>> {
    const now = this.clock();
    return this.upToDate(
      organizationId,
      async (commerce) => pageSlice(await commerce.allocationsInForcePage(now, page), page),
      now,
    );
  }

  private upToDate<T>(
    organizationId: string,
    read: (commerce: OrganizationCommerce) => Promise<T>,
    now: Date = this.clock(),
  ): Promise<T> {
    return this.store.forOrganization(organizationId, async (commerce) => {
      await this.engine.bringUpToDate(commerce, this.engine.reader(commerce), organizationId, now);
      return read(commerce);
    });
  }
}
