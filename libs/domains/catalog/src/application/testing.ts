import { inMemoryPage, instantKey, type PageRequest } from '@pilo/pagination';
import { generateId } from '@pilo/ids';
import { ALLOCATION_ID_PREFIX } from '../domain/catalog.constants.js';
import { CatalogSettings } from '../domain/catalog-settings.js';
import type {
  AllocationState,
  AllocationToGrant,
  EntitlementType,
  MarketState,
  ProductGroupState,
  ProductTranslationState,
  ProductRevisionState,
  ProductState,
  Person,
  PriceState,
  PurchaseState,
  SalesSubscriptionStatus,
  SubscriptionState,
} from '../domain/catalog.types.js';
import { Market } from '../domain/market.js';
import { ProductGroup } from '../domain/product-group.js';
import { ProductRevision } from '../domain/product-revision.js';
import { ProductTranslation } from '../domain/product-translation.js';
import { Product } from '../domain/product.js';
import { Price } from '../domain/price.js';
import { Purchase } from '../domain/purchase.js';
import { Subscription } from '../domain/subscription.js';
import type {
  CatalogLookups,
  CatalogSettingsRepository,
  CommerceStore,
  MarketRepository,
  ProductCustomerCounts,
  ProductGroupRepository,
  ProductHoldingCount,
  ProductTranslationRepository,
  ProductRepository,
  ProductRevisionRepository,
  OrganizationCommerce,
  CustomerDirectory,
  OrganizationDirectory,
  OrganizationLabel,
  OrganizationMembership,
  PaymentHealth,
  SubscriptionDiscountLine,
  SubscriptionDiscounts,
  SubscriptionProviders,
  PersonResolver,
  PriceRepository,
  PurchaseSalesCounts,
  PurchaseSalesCriteria,
  SalesScope,
  SubscriptionSalesCounts,
  SubscriptionSalesCriteria,
  SubscriptionSalesFilter,
} from './catalog.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).

export class InMemoryProducts implements ProductRepository {
  readonly rows = new Map<string, ProductState>();
  readonly sold = new Set<string>();

  constructor(private readonly revisions: InMemoryRevisions) {}

  async list() {
    return [...this.rows.values()].map((state) => Product.restore(state));
  }

  async findByKey(key: string) {
    const state = [...this.rows.values()].find((candidate) => candidate.key === key);
    return state ? Product.restore(state) : null;
  }

  async findById(id: string) {
    const state = this.rows.get(id);
    return state ? Product.restore(state) : null;
  }

  async insert(product: Product, firstRevision: ProductRevision) {
    if (await this.findByKey(product.key)) {
      return 'key_taken' as const;
    }
    this.rows.set(product.id, product.toState());
    this.revisions.rows.set(firstRevision.id, firstRevision.toState());
    return 'saved' as const;
  }

  async save(product: Product) {
    this.rows.set(product.id, product.toState());
  }

  async isSold(productId: string) {
    return this.sold.has(productId);
  }

  async delete(productId: string) {
    this.rows.delete(productId);
  }
}

export class InMemoryRevisions implements ProductRevisionRepository {
  readonly rows = new Map<string, ProductRevisionState>();
  products?: InMemoryProducts;

  async findById(id: string) {
    const state = this.rows.get(id);
    return state ? ProductRevision.restore(state) : null;
  }

  async findByNumber(productId: string, number: number) {
    const state = [...this.rows.values()].find(
      (candidate) => candidate.productId === productId && candidate.number === number,
    );
    return state ? ProductRevision.restore(state) : null;
  }

  async listForProduct(productId: string) {
    return [...this.rows.values()]
      .filter((state) => state.productId === productId)
      .map((state) => ProductRevision.restore(state));
  }

  async publish(product: Product, revision: ProductRevision) {
    this.products?.rows.set(product.id, product.toState());
    this.rows.set(revision.id, revision.toState());
  }

  async entitlementTypes() {
    const types = new Map<string, EntitlementType>();
    for (const revision of this.rows.values()) {
      for (const grant of revision.entitlements) {
        types.set(grant.key, grant.type);
      }
    }
    return types;
  }
}

export class InMemoryPrices implements PriceRepository {
  readonly rows = new Map<string, PriceState>();

  async findById(id: string) {
    const state = this.rows.get(id);
    return state ? Price.restore(state) : null;
  }

  async listForProduct(productId: string) {
    return [...this.rows.values()]
      .filter((state) => state.productId === productId)
      .map((state) => Price.restore(state));
  }

  async insert(price: Price) {
    this.rows.set(price.id, price.toState());
  }

  async save(price: Price) {
    this.rows.set(price.id, price.toState());
  }
}

export class InMemoryGroups implements ProductGroupRepository {
  readonly rows = new Map<string, ProductGroupState>();

  constructor(private readonly products: InMemoryProducts) {}

  async list() {
    return [...this.rows.values()].map((state) => ProductGroup.restore(state));
  }

  async findByKey(key: string) {
    const state = [...this.rows.values()].find((candidate) => candidate.key === key);
    return state ? ProductGroup.restore(state) : null;
  }

  async findById(id: string) {
    const state = this.rows.get(id);
    return state ? ProductGroup.restore(state) : null;
  }

  async insert(group: ProductGroup) {
    if (await this.findByKey(group.key)) {
      return 'key_taken' as const;
    }
    this.rows.set(group.id, group.toState());
    return 'saved' as const;
  }

  async save(group: ProductGroup) {
    this.rows.set(group.id, group.toState());
  }

  async hasProducts(groupId: string) {
    return [...this.products.rows.values()].some((product) => product.groupId === groupId);
  }

  async delete(groupId: string) {
    this.rows.delete(groupId);
  }
}

export class InMemoryMarkets implements MarketRepository {
  readonly rows = new Map<string, MarketState>();

  async list() {
    return [...this.rows.values()].map((state) => Market.restore(state));
  }

  async findByKey(key: string) {
    const state = [...this.rows.values()].find((candidate) => candidate.key === key);
    return state ? Market.restore(state) : null;
  }

  async findById(id: string) {
    const state = this.rows.get(id);
    return state ? Market.restore(state) : null;
  }

  async insert(market: Market) {
    if (await this.findByKey(market.key)) {
      return 'key_taken' as const;
    }
    this.rows.set(market.id, market.toState());
    return 'saved' as const;
  }

  async save(market: Market) {
    this.rows.set(market.id, market.toState());
  }
}

export class InMemoryTranslations implements ProductTranslationRepository {
  readonly rows = new Map<string, ProductTranslationState>();

  async listForRevisions(revisionIds: string[]) {
    return [...this.rows.values()]
      .filter((state) => revisionIds.includes(state.revisionId))
      .map((state) => ProductTranslation.restore(state));
  }

  async put(translation: ProductTranslation) {
    this.rows.set(`${translation.revisionId}:${translation.locale}`, translation.toState());
  }

  async delete(revisionId: string, locale: string) {
    return this.rows.delete(`${revisionId}:${locale}`);
  }
}

export class InMemoryCatalogSettings implements CatalogSettingsRepository {
  state = CatalogSettings.initial().toState();

  async get() {
    return CatalogSettings.restore(this.state);
  }

  async save(settings: CatalogSettings) {
    this.state = settings.toState();
  }
}

export class InMemoryCommerce implements CommerceStore {
  readonly subscriptions = new Map<string, SubscriptionState>();
  readonly purchases = new Map<string, PurchaseState>();
  readonly allocations: AllocationState[] = [];
  // What the last page was asked with: a list read page by page never reads more.
  lastPageRequest: PageRequest | undefined;

  constructor(private readonly lookups: CatalogLookups) {}

  forOrganization<T>(
    organizationId: string,
    work: (commerce: OrganizationCommerce) => Promise<T>,
  ): Promise<T> {
    return work({
      lookups: this.lookups,
      subscriptions: async () =>
        [...this.subscriptions.values()]
          .filter((state) => state.organizationId === organizationId)
          .map((state) => Subscription.restore(state)),
      purchases: async () =>
        [...this.purchases.values()]
          .filter((state) => state.organizationId === organizationId)
          .map((state) => Purchase.restore(state)),
      allocations: async (owner) =>
        this.allocations.filter(
          (allocation) =>
            (owner.subscriptionId !== undefined &&
              allocation.subscriptionId === owner.subscriptionId) ||
            (owner.purchaseId !== undefined && allocation.purchaseId === owner.purchaseId),
        ),
      allAllocations: async () =>
        this.allocations.filter((allocation) => allocation.organizationId === organizationId),
      liveSubscriptionsPage: async (request) => {
        this.lastPageRequest = request;
        return inMemoryPage(
          [...this.subscriptions.values()]
            .filter((state) => state.organizationId === organizationId && state.status !== 'ended')
            .map((state) => Subscription.restore(state)),
          request,
          {
            keyOf: (item) => [instantKey(item.toState().createdAt), item.id],
            idOf: (item) => item.id,
          },
        );
      },
      purchasesPage: async (request) => {
        this.lastPageRequest = request;
        return inMemoryPage(
          [...this.purchases.values()]
            .filter((state) => state.organizationId === organizationId)
            .map((state) => Purchase.restore(state)),
          request,
          {
            keyOf: (item) => [instantKey(item.toState().createdAt), item.id],
            idOf: (item) => item.id,
          },
        );
      },
      allocationsInForcePage: async (now, request) => {
        this.lastPageRequest = request;
        return inMemoryPage(
          this.allocations.filter(
            (allocation) =>
              allocation.organizationId === organizationId &&
              allocation.periodStart <= now &&
              (allocation.periodEnd === null || allocation.periodEnd > now) &&
              (allocation.expiresAt === null || allocation.expiresAt > now),
          ),
          request,
          {
            keyOf: (item) => [instantKey(item.periodStart), instantKey(item.createdAt), item.id],
            idOf: (item) => item.id,
          },
        );
      },
      insertSubscription: async (subscription) => {
        this.subscriptions.set(subscription.id, subscription.toState());
      },
      saveSubscription: async (subscription) => {
        this.subscriptions.set(subscription.id, subscription.toState());
      },
      insertPurchase: async (purchase) => {
        this.purchases.set(purchase.id, purchase.toState());
      },
      savePurchase: async (purchase) => {
        this.purchases.set(purchase.id, purchase.toState());
      },
      grant: async (owner, allocations: AllocationToGrant[], now) => {
        for (const allocation of allocations) {
          if (
            allocation.idempotencyKey !== null &&
            this.allocations.some(
              (existing) => existing.idempotencyKey === allocation.idempotencyKey,
            )
          ) {
            continue;
          }
          this.allocations.push({
            id: generateId(ALLOCATION_ID_PREFIX),
            organizationId: owner.organizationId,
            subscriptionId: owner.subscriptionId ?? null,
            purchaseId: owner.purchaseId ?? null,
            ...allocation,
            createdAt: now,
          });
        }
      },
    });
  }

  async organizationOfSubscription(subscriptionId: string) {
    return this.subscriptions.get(subscriptionId)?.organizationId ?? null;
  }

  async salesSubscriptions(criteria: SubscriptionSalesCriteria) {
    return this.sales(criteria)
      .filter(
        (state) =>
          (criteria.status === undefined || salesStatusOf(state, criteria) === criteria.status) &&
          (criteria.before === undefined || state.id < criteria.before),
      )
      .toSorted((a, b) => b.id.localeCompare(a.id))
      .slice(0, criteria.limit)
      .map((state) => Subscription.restore(state));
  }

  async salesSubscriptionCounts(filter: SubscriptionSalesFilter, recentSince: Date) {
    const counts: SubscriptionSalesCounts = {
      trialing: 0,
      active: 0,
      past_due: 0,
      ending: 0,
      ended: 0,
      endedRecently: 0,
    };
    for (const state of this.sales(filter)) {
      const status = salesStatusOf(state, filter);
      counts[status] += 1;
      if (status === 'ended' && (state.endsAt ?? state.updatedAt) >= recentSince) {
        counts.endedRecently += 1;
      }
    }
    return counts;
  }

  async salesPurchases(criteria: PurchaseSalesCriteria) {
    return [...this.purchases.values()]
      .filter(
        (state) =>
          inScope(state, criteria) &&
          (criteria.status === undefined || state.status === criteria.status) &&
          (criteria.before === undefined || state.id < criteria.before),
      )
      .toSorted((a, b) => b.id.localeCompare(a.id))
      .slice(0, criteria.limit)
      .map((state) => Purchase.restore(state));
  }

  async salesPurchaseCounts(filter: SalesScope, recentSince: Date) {
    const counts: PurchaseSalesCounts = { completed: 0, refunded: 0, purchasedRecently: 0 };
    for (const state of this.purchases.values()) {
      if (inScope(state, filter)) {
        counts[state.status] += 1;
        counts.purchasedRecently += state.purchasedAt >= recentSince ? 1 : 0;
      }
    }
    return counts;
  }

  private sales(filter: SubscriptionSalesFilter) {
    return [...this.subscriptions.values()].filter((state) => inScope(state, filter));
  }

  async organizationOfPurchase(purchaseId: string) {
    return this.purchases.get(purchaseId)?.organizationId ?? null;
  }

  async holdingsOfRevisions(revisionIds: string[]) {
    return {
      subscriptions: [...this.subscriptions.values()]
        .filter((state) => revisionIds.includes(state.revisionId) && state.status !== 'ended')
        .toSorted((a, b) => a.id.localeCompare(b.id))
        .map((state) => Subscription.restore(state)),
      purchases: [...this.purchases.values()]
        .filter((state) => revisionIds.includes(state.revisionId) && state.status === 'completed')
        .toSorted((a, b) => a.id.localeCompare(b.id))
        .map((state) => Purchase.restore(state)),
    };
  }

  async organizationsWithRevisions(revisionIds: string[]) {
    return [
      ...new Set(
        [...this.subscriptions.values(), ...this.purchases.values()]
          .filter((state) => revisionIds.includes(state.revisionId))
          .map((state) => state.organizationId),
      ),
    ];
  }

  async productCustomerCounts(productId: string, now: Date): Promise<ProductCustomerCounts> {
    const live = [...this.subscriptions.values()].filter(
      (state) => state.status !== 'ended' && (state.endsAt === null || state.endsAt > now),
    );
    const held = [
      ...live.filter((state) => state.productId === productId).map(holding('subscription')),
      ...[...this.purchases.values()]
        .filter((state) => state.productId === productId && state.status === 'completed')
        .map(holding('purchase')),
    ];
    const holdings = new Map<string, ProductHoldingCount>();
    const owners = new Map<string, Set<string>>();
    for (const state of held) {
      const key = `${state.kind}:${state.revisionId}:${state.priceId}`;
      const row = holdings.get(key) ?? {
        kind: state.kind,
        revisionId: state.revisionId,
        priceId: state.priceId,
        count: 0,
        quantity: 0,
      };
      holdings.set(key, { ...row, count: row.count + 1, quantity: row.quantity + state.quantity });
      owners.set(
        state.revisionId,
        (owners.get(state.revisionId) ?? new Set()).add(state.organizationId),
      );
    }
    const scheduled = new Map<string, number>();
    for (const state of live) {
      if (state.pendingChange?.productId === productId) {
        const { revisionId } = state.pendingChange;
        scheduled.set(revisionId, (scheduled.get(revisionId) ?? 0) + 1);
      }
    }
    return {
      holdings: [...holdings.values()],
      organizationsByRevision: [...owners].map(([revisionId, organizations]) => ({
        revisionId,
        organizations: organizations.size,
      })),
      scheduledByRevision: [...scheduled].map(([revisionId, subscriptions]) => ({
        revisionId,
        subscriptions,
      })),
      organizations: new Set(held.map((state) => state.organizationId)).size,
    };
  }

  async organizationsWithDueSubscriptions(now: Date, limit: number) {
    const due = [...this.subscriptions.values()]
      .filter(
        (state) =>
          state.status !== 'ended' &&
          state.management === 'AUTONOMOUS' &&
          state.currentPeriodEnd <= now,
      )
      .toSorted((a, b) => a.currentPeriodEnd.getTime() - b.currentPeriodEnd.getTime());
    return [...new Set(due.map((state) => state.organizationId))].slice(0, limit);
  }
}

// The product and organizations a Sales list is restricted to.
function inScope(
  state: { productId: string; organizationId: string; createdAt: Date },
  scope: SalesScope,
): boolean {
  return (
    (scope.productId === undefined || state.productId === scope.productId) &&
    (scope.organizationIds === undefined || scope.organizationIds.includes(state.organizationId)) &&
    (scope.from === undefined || state.createdAt >= scope.from) &&
    (scope.to === undefined || state.createdAt < scope.to)
  );
}

// Same rules as the Postgres store's Sales statuses.
function salesStatusOf(
  state: SubscriptionState,
  filter: SubscriptionSalesFilter,
): SalesSubscriptionStatus {
  if (state.status === 'ended' || (state.endsAt !== null && state.endsAt <= filter.now)) {
    return 'ended';
  }
  if (filter.pastDueIds.includes(state.id)) {
    return 'past_due';
  }
  if (state.endsAt) {
    return 'ending';
  }
  return state.trialEndsAt !== null && filter.now < state.trialEndsAt ? 'trialing' : 'active';
}

export class InMemoryOrganizations implements OrganizationDirectory, PersonResolver {
  readonly organizations = new Set<string>();
  readonly members = new Map<string, string[]>();
  readonly people = new Map<string, Person>();

  async membership(
    organizationId: string,
    accountId: string,
  ): Promise<OrganizationMembership | null> {
    if (!this.organizations.has(organizationId)) {
      return null;
    }
    return { permissions: this.members.get(`${organizationId}:${accountId}`) ?? null };
  }

  async resolve(sessionToken: string) {
    return this.people.get(sessionToken) ?? null;
  }
}

// The organizations domain's labels, and their search by exact id or part of a name.
export class InMemoryCustomers implements CustomerDirectory {
  readonly labelsById = new Map<string, OrganizationLabel>();

  async search(query: string, limit: number) {
    return [...this.labelsById.values()]
      .filter(
        (label) =>
          label.id === query ||
          label.ownerEmail === query ||
          (label.name ?? '').toLowerCase().includes(query.toLowerCase()),
      )
      .slice(0, limit)
      .map((label) => label.id);
  }

  async labels(organizationIds: string[]) {
    return organizationIds.flatMap((id) => this.labelsById.get(id) ?? []);
  }
}

// Billing's past due subscriptions.
export class InMemoryPaymentHealth implements PaymentHealth {
  readonly entries: { subscriptionId: string; graceEndsAt: Date | null }[] = [];

  async pastDue() {
    return this.entries;
  }
}

// Billing's payment providers of paid subscriptions, by catalog subscription id.
export class InMemorySubscriptionDiscounts implements SubscriptionDiscounts {
  readonly lines: SubscriptionDiscountLine[] = [];

  async discountsOf(subscriptionIds: string[]) {
    return this.lines.filter((line) => subscriptionIds.includes(line.subscriptionId));
  }
}

export class InMemorySubscriptionProviders implements SubscriptionProviders {
  readonly providers = new Map<string, string>();

  async providersOf() {
    return [...this.providers].map(([subscriptionId, provider]) => ({ subscriptionId, provider }));
  }
}

// One live subscription or completed purchase, as productCustomerCounts groups them.
function holding(kind: 'subscription' | 'purchase') {
  return (state: {
    organizationId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
  }) => ({
    kind,
    organizationId: state.organizationId,
    revisionId: state.revisionId,
    priceId: state.priceId,
    quantity: state.quantity,
  });
}
