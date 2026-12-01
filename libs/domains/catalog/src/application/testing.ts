import { generateId } from '@pilo/ids';
import { ALLOCATION_ID_PREFIX } from '../domain/catalog.constants.js';
import { CatalogSettings } from '../domain/catalog-settings.js';
import type {
  AllocationState,
  AllocationToGrant,
  EntitlementType,
  MarketState,
  OfferGroupState,
  OfferTranslationState,
  OfferRevisionState,
  OfferState,
  Person,
  PriceState,
  PurchaseState,
  SalesSubscriptionStatus,
  SubscriptionState,
} from '../domain/catalog.types.js';
import { Market } from '../domain/market.js';
import { OfferGroup } from '../domain/offer-group.js';
import { OfferRevision } from '../domain/offer-revision.js';
import { OfferTranslation } from '../domain/offer-translation.js';
import { Offer } from '../domain/offer.js';
import { Price } from '../domain/price.js';
import { Purchase } from '../domain/purchase.js';
import { Subscription } from '../domain/subscription.js';
import type {
  CatalogLookups,
  CatalogSettingsRepository,
  CommerceStore,
  MarketRepository,
  OfferGroupRepository,
  OfferTranslationRepository,
  OfferRepository,
  OfferRevisionRepository,
  OrganizationCommerce,
  CustomerDirectory,
  OrganizationDirectory,
  OrganizationLabel,
  OrganizationMembership,
  PaymentHealth,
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

export class InMemoryOffers implements OfferRepository {
  readonly rows = new Map<string, OfferState>();
  readonly sold = new Set<string>();

  constructor(private readonly revisions: InMemoryRevisions) {}

  async list() {
    return [...this.rows.values()].map((state) => Offer.restore(state));
  }

  async findByKey(key: string) {
    const state = [...this.rows.values()].find((candidate) => candidate.key === key);
    return state ? Offer.restore(state) : null;
  }

  async findById(id: string) {
    const state = this.rows.get(id);
    return state ? Offer.restore(state) : null;
  }

  async insert(offer: Offer, firstRevision: OfferRevision) {
    if (await this.findByKey(offer.key)) {
      return 'key_taken' as const;
    }
    this.rows.set(offer.id, offer.toState());
    this.revisions.rows.set(firstRevision.id, firstRevision.toState());
    return 'saved' as const;
  }

  async save(offer: Offer) {
    this.rows.set(offer.id, offer.toState());
  }

  async isSold(offerId: string) {
    return this.sold.has(offerId);
  }

  async delete(offerId: string) {
    this.rows.delete(offerId);
  }
}

export class InMemoryRevisions implements OfferRevisionRepository {
  readonly rows = new Map<string, OfferRevisionState>();
  offers?: InMemoryOffers;

  async findById(id: string) {
    const state = this.rows.get(id);
    return state ? OfferRevision.restore(state) : null;
  }

  async findByNumber(offerId: string, number: number) {
    const state = [...this.rows.values()].find(
      (candidate) => candidate.offerId === offerId && candidate.number === number,
    );
    return state ? OfferRevision.restore(state) : null;
  }

  async listForOffer(offerId: string) {
    return [...this.rows.values()]
      .filter((state) => state.offerId === offerId)
      .map((state) => OfferRevision.restore(state));
  }

  async publish(offer: Offer, revision: OfferRevision) {
    this.offers?.rows.set(offer.id, offer.toState());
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

  async listForOffer(offerId: string) {
    return [...this.rows.values()]
      .filter((state) => state.offerId === offerId)
      .map((state) => Price.restore(state));
  }

  async insert(price: Price) {
    this.rows.set(price.id, price.toState());
  }

  async save(price: Price) {
    this.rows.set(price.id, price.toState());
  }
}

export class InMemoryGroups implements OfferGroupRepository {
  readonly rows = new Map<string, OfferGroupState>();

  constructor(private readonly offers: InMemoryOffers) {}

  async list() {
    return [...this.rows.values()].map((state) => OfferGroup.restore(state));
  }

  async findByKey(key: string) {
    const state = [...this.rows.values()].find((candidate) => candidate.key === key);
    return state ? OfferGroup.restore(state) : null;
  }

  async findById(id: string) {
    const state = this.rows.get(id);
    return state ? OfferGroup.restore(state) : null;
  }

  async insert(group: OfferGroup) {
    if (await this.findByKey(group.key)) {
      return 'key_taken' as const;
    }
    this.rows.set(group.id, group.toState());
    return 'saved' as const;
  }

  async save(group: OfferGroup) {
    this.rows.set(group.id, group.toState());
  }

  async hasOffers(groupId: string) {
    return [...this.offers.rows.values()].some((offer) => offer.groupId === groupId);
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

export class InMemoryTranslations implements OfferTranslationRepository {
  readonly rows = new Map<string, OfferTranslationState>();

  async listForRevisions(revisionIds: string[]) {
    return [...this.rows.values()]
      .filter((state) => revisionIds.includes(state.revisionId))
      .map((state) => OfferTranslation.restore(state));
  }

  async put(translation: OfferTranslation) {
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

  async organizationsWithRevisions(revisionIds: string[]) {
    return [
      ...new Set(
        [...this.subscriptions.values(), ...this.purchases.values()]
          .filter((state) => revisionIds.includes(state.revisionId))
          .map((state) => state.organizationId),
      ),
    ];
  }
}

// The offer and organizations a Sales list is restricted to.
function inScope(state: { offerId: string; organizationId: string }, scope: SalesScope): boolean {
  return (
    (scope.offerId === undefined || state.offerId === scope.offerId) &&
    (scope.organizationIds === undefined || scope.organizationIds.includes(state.organizationId))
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
  return state.endsAt ? 'ending' : 'active';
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
export class InMemorySubscriptionProviders implements SubscriptionProviders {
  readonly providers = new Map<string, string>();

  async providersOf() {
    return [...this.providers].map(([subscriptionId, provider]) => ({ subscriptionId, provider }));
  }
}
