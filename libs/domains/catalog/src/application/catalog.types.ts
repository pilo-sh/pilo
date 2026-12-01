import type { CatalogSettings } from '../domain/catalog-settings.js';
import type { Market } from '../domain/market.js';
import type { OfferGroup } from '../domain/offer-group.js';
import type { OfferTranslation } from '../domain/offer-translation.js';
import type {
  AllocationDefinition,
  AllocationState,
  AllocationToGrant,
  CancelTiming,
  ChangeTiming,
  EntitlementGrant,
  EntitlementType,
  EntitlementValue,
  GroupSelection,
  OfferKind,
  Person,
  PriceInterval,
  PriceType,
  PurchaseStatus,
  SalesSubscriptionStatus,
  SubscriptionManagement,
  TranslationContent,
} from '../domain/catalog.types.js';
import type { OfferRevision } from '../domain/offer-revision.js';
import type { Offer } from '../domain/offer.js';
import type { Price } from '../domain/price.js';
import type { Purchase } from '../domain/purchase.js';
import type { Subscription } from '../domain/subscription.js';

// Ports implemented by the infrastructure layer.

export interface OfferRepository {
  list(): Promise<Offer[]>;
  findByKey(key: string): Promise<Offer | null>;
  findById(id: string): Promise<Offer | null>;
  // 'key_taken' when another offer has the key.
  insert(offer: Offer, firstRevision: OfferRevision): Promise<'saved' | 'key_taken'>;
  save(offer: Offer): Promise<void>;
  // Whether a subscription or purchase ever referenced the offer (across organizations).
  isSold(offerId: string): Promise<boolean>;
  delete(offerId: string): Promise<void>;
}

export interface OfferRevisionRepository {
  findById(id: string): Promise<OfferRevision | null>;
  findByNumber(offerId: string, number: number): Promise<OfferRevision | null>;
  listForOffer(offerId: string): Promise<OfferRevision[]>;
  // Publishes a new revision and makes it the offer's current one atomically.
  publish(offer: Offer, revision: OfferRevision): Promise<void>;
  // Type of every entitlement key used in the catalog.
  entitlementTypes(): Promise<Map<string, EntitlementType>>;
}

export interface PriceRepository {
  findById(id: string): Promise<Price | null>;
  listForOffer(offerId: string): Promise<Price[]>;
  insert(price: Price): Promise<void>;
  save(price: Price): Promise<void>;
}

export interface OfferGroupRepository {
  list(): Promise<OfferGroup[]>;
  findByKey(key: string): Promise<OfferGroup | null>;
  findById(id: string): Promise<OfferGroup | null>;
  insert(group: OfferGroup): Promise<'saved' | 'key_taken'>;
  save(group: OfferGroup): Promise<void>;
  hasOffers(groupId: string): Promise<boolean>;
  delete(groupId: string): Promise<void>;
}

export interface MarketRepository {
  list(): Promise<Market[]>;
  findByKey(key: string): Promise<Market | null>;
  findById(id: string): Promise<Market | null>;
  insert(market: Market): Promise<'saved' | 'key_taken'>;
  save(market: Market): Promise<void>;
}

export interface OfferTranslationRepository {
  listForRevisions(revisionIds: string[]): Promise<OfferTranslation[]>;
  // Creates or replaces the translation of a revision in a locale.
  put(translation: OfferTranslation): Promise<void>;
  // false when there was none.
  delete(revisionId: string, locale: string): Promise<boolean>;
}

export interface CatalogSettingsRepository {
  get(): Promise<CatalogSettings>;
  save(settings: CatalogSettings): Promise<void>;
}

// Catalog reads made under an organization's lock: they run in its transaction, never on a
// second pooled connection (which could deadlock the pool while every connection waits for
// the lock).
export interface CatalogLookups {
  offers: Pick<OfferRepository, 'findById' | 'findByKey'>;
  revisions: Pick<OfferRevisionRepository, 'findById' | 'findByNumber'>;
  prices: Pick<PriceRepository, 'findById'>;
  groups: Pick<OfferGroupRepository, 'findById' | 'list'>;
  markets: Pick<MarketRepository, 'findById'>;
  settings: Pick<CatalogSettingsRepository, 'get'>;
}

// What one organization owns, read and changed under a lock on the organization.
export interface OrganizationCommerce {
  readonly lookups: CatalogLookups;
  subscriptions(): Promise<Subscription[]>;
  purchases(): Promise<Purchase[]>;
  allocations(owner: { subscriptionId?: string; purchaseId?: string }): Promise<AllocationState[]>;
  allAllocations(): Promise<AllocationState[]>;
  insertSubscription(subscription: Subscription): Promise<void>;
  saveSubscription(subscription: Subscription): Promise<void>;
  insertPurchase(purchase: Purchase): Promise<void>;
  savePurchase(purchase: Purchase): Promise<void>;
  // Idempotent: allocations whose key was already recorded are skipped.
  grant(
    owner: { organizationId: string; subscriptionId?: string; purchaseId?: string },
    allocations: AllocationToGrant[],
    now: Date,
  ): Promise<void>;
}

export interface CommerceStore {
  // Runs `work` under a lock on the organization's commerce: concurrent changes and lazy
  // renewals are serialized.
  forOrganization<T>(
    organizationId: string,
    work: (commerce: OrganizationCommerce) => Promise<T>,
  ): Promise<T>;
  // Cross-organization reads (admin): where a subscription or purchase lives.
  organizationOfSubscription(subscriptionId: string): Promise<string | null>;
  organizationOfPurchase(purchaseId: string): Promise<string | null>;
  // The admin's Sales list (cross-organization read).
  salesSubscriptions(criteria: SubscriptionSalesCriteria): Promise<Subscription[]>;
  salesSubscriptionCounts(
    filter: SubscriptionSalesFilter,
    recentSince: Date,
  ): Promise<SubscriptionSalesCounts>;
  salesPurchases(criteria: PurchaseSalesCriteria): Promise<Purchase[]>;
  salesPurchaseCounts(filter: SalesScope, recentSince: Date): Promise<PurchaseSalesCounts>;
  // Organizations holding subscriptions or purchases of these revisions (revision migration).
  organizationsWithRevisions(revisionIds: string[]): Promise<string[]>;
}

export interface PersonResolver {
  resolve(sessionToken: string): Promise<Person | null>;
}

export interface OrganizationMembership {
  // null when the account is not a member.
  permissions: string[] | null;
}

// What a Sales list is restricted to: an offer, the organizations a search found.
export interface SalesScope {
  offerId?: string;
  // Only these organizations (a search); undefined for every organization.
  organizationIds?: string[];
}

// The admin's Sales list of subscriptions, across organizations, newest first.
export interface SubscriptionSalesFilter extends SalesScope {
  // Catalog subscriptions billing reports past due.
  pastDueIds: string[];
  now: Date;
}

export interface SubscriptionSalesCriteria extends SubscriptionSalesFilter {
  status?: SalesSubscriptionStatus;
  // Only subscriptions created before this one (its id), for the next page.
  before?: string;
  limit: number;
}

export type SubscriptionSalesCounts = Record<SalesSubscriptionStatus, number> & {
  // Ended since `recentSince`.
  endedRecently: number;
};

// How the admin's lists name an organization (organizations domain).
export interface OrganizationLabel {
  id: string;
  // null for a PERSONAL organization.
  name: string | null;
  ownerEmail: string | null;
}

// The organizations domain, for the admin's lists.
export interface CustomerDirectory {
  // Ids of the organizations a query finds (an id, an owner's email or part of a name), at most
  // `limit`.
  search(query: string, limit: number): Promise<string[]>;
  labels(organizationIds: string[]): Promise<OrganizationLabel[]>;
}

// The billing domain: subscriptions whose renewal failed, in their grace.
export interface PaymentHealth {
  pastDue(): Promise<{ subscriptionId: string; graceEndsAt: Date | null }[]>;
}

export interface ListSalesSubscriptionsInput {
  status?: SalesSubscriptionStatus;
  offerKey?: string;
  query?: string;
  before?: string;
  limit?: number;
}

export interface SalesSubscriptionView extends SubscriptionView {
  status: SalesSubscriptionStatus;
  organization: OrganizationLabel;
  // The next renewal of an active or past due subscription.
  renewsAt: Date | null;
  graceEndsAt: Date | null;
}

// The admin's Sales list of purchases, across organizations, newest first.
export interface PurchaseSalesCriteria extends SalesScope {
  status?: PurchaseStatus;
  // Only purchases created before this one (its id), for the next page.
  before?: string;
  limit: number;
}

export type PurchaseSalesCounts = Record<PurchaseStatus, number> & {
  // Purchased since `recentSince`, refunded or not.
  purchasedRecently: number;
};

export interface ListSalesPurchasesInput {
  status?: PurchaseStatus;
  offerKey?: string;
  query?: string;
  before?: string;
  limit?: number;
}

export interface SalesPurchaseView extends PurchaseView {
  organization: OrganizationLabel;
  // BILLING: paid through the payment provider, refunded there; AUTONOMOUS: granted by the
  // console or the API, refunded here.
  management: SubscriptionManagement;
}

export interface SalesPurchasePage {
  items: SalesPurchaseView[];
  next: string | null;
  // For the same offer and search, whatever the status.
  counts: PurchaseSalesCounts;
}

export interface SalesSubscriptionPage {
  items: SalesSubscriptionView[];
  next: string | null;
  // For the same offer and search, whatever the status.
  counts: SubscriptionSalesCounts;
}

// The organizations domain.
export interface OrganizationDirectory {
  // null when the organization does not exist or is deleted.
  membership(organizationId: string, accountId: string): Promise<OrganizationMembership | null>;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface OfferInput {
  entitlements: EntitlementGrant[];
  allocations: AllocationDefinition[];
}

export interface CreateOfferInput extends OfferInput {
  key: string;
  kind: OfferKind;
  name: string;
  groupKey?: string | null;
}

export interface PriceView {
  price: Price;
  market: Market | null;
}

export interface OfferView {
  offer: Offer;
  group: OfferGroup | null;
  revisions: OfferRevision[];
  translations: OfferTranslation[];
  prices: PriceView[];
}

// One offer as a pricing page shows it: its current revision, resolved description and the
// prices resolved for the market.
export interface CatalogEntry {
  offer: Offer;
  group: OfferGroup | null;
  revision: OfferRevision;
  translation: OfferTranslation | null;
  prices: PriceView[];
}

export interface BrowseCatalogInput {
  locale?: string;
  marketKey?: string;
}

export interface CreateOfferGroupInput {
  key: string;
  name: string;
  selection: GroupSelection;
}

export interface UpdateOfferGroupInput {
  groupKey: string;
  name?: string;
  defaultOffer?: { offerKey: string; priceId: string } | null;
}

export interface CreateMarketInput {
  key: string;
  name: string;
  countries: string[];
  currency: string;
}

export interface UpdateMarketInput {
  marketKey: string;
  name?: string;
  countries?: string[];
  active?: boolean;
}

export interface TranslationInput {
  offerKey: string;
  revision: number;
  locale: string;
}

export interface AddPriceInput {
  offerKey: string;
  marketKey?: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval?: PriceInterval | null;
  intervalCount?: number;
}

export interface MigrateRevisionInput {
  offerKey: string;
  toRevision: number;
  fromRevisions: number[];
  effective: ChangeTiming;
}

export interface MigrationResult {
  subscriptions: number;
  purchases: number;
}

export interface SubscribeInput {
  organizationId: string;
  offerKey: string;
  priceId: string;
  quantity?: number;
}

export interface ChangeSubscriptionInput {
  subscriptionId: string;
  offerKey?: string;
  priceId?: string;
  quantity?: number;
  effective?: ChangeTiming;
}

export interface CancelSubscriptionInput {
  subscriptionId: string;
  effective: CancelTiming;
}

export interface SubscriptionView {
  subscription: Subscription;
  offer: Offer;
  revision: OfferRevision;
  price: PriceView;
  pendingChange: { offer: Offer; revision: OfferRevision; price: PriceView } | null;
}

export interface PurchaseView {
  purchase: Purchase;
  offer: Offer;
  revision: OfferRevision;
  price: PriceView;
}

// The active offer of the instance's primary group, from a subscription or a purchase.
export interface PrimaryOffer {
  offer: Offer;
  revision: OfferRevision;
  origin: 'subscription' | 'purchase';
}

export interface OrganizationCatalogView {
  entitlements: Record<string, EntitlementValue>;
  primaryOffer: PrimaryOffer | null;
  subscriptions: SubscriptionView[];
  purchases: PurchaseView[];
  // Allocations in force now (not expired, current period).
  allocations: AllocationState[];
}

export interface CatalogSettingsView {
  settings: CatalogSettings;
  primaryGroupKey: string | null;
}

export interface CatalogSettingsInput {
  primaryGroupKey?: string | null;
  defaultLocale?: string;
  supportedLocales?: string[];
  upgradeTiming?: ChangeTiming;
  downgradeTiming?: ChangeTiming;
}

export type TranslationWrite = TranslationInput & { content: TranslationContent };

// What billing may sell, as the catalog declares it now (billing keeps it as the sale's
// snapshot).
export type BillingSale =
  | {
      sellable: true;
      offerId: string;
      offerName: string;
      revisionId: string;
      priceId: string;
      type: PriceType;
      amount: number;
      currency: string;
      interval: PriceInterval | null;
      intervalCount: number;
    }
  | { sellable: false; reason: 'PRICE_NOT_FOUND' | 'NOT_SELLABLE' | 'GROUP_ALREADY_ACTIVE' };

// A plan billing applies: the revision sold when billing knows it, otherwise the current
// revision of the price's offer (a change made at the provider).
export interface BillingPlan {
  revisionId?: string;
  priceId: string;
  quantity: number;
}

export type BillingChange =
  | {
      allowed: true;
      offerName: string;
      revisionId: string;
      priceId: string;
      quantity: number;
      isUpgrade: boolean;
      // The catalog policy for this direction (upgradeTiming / downgradeTiming).
      timing: ChangeTiming;
    }
  | {
      allowed: false;
      reason:
        | 'SUBSCRIPTION_NOT_FOUND'
        | 'PRICE_NOT_FOUND'
        | 'NOT_SELLABLE'
        | 'NOT_SAME_GROUP'
        | 'NO_CHANGE';
    };

export interface RecordBillingPurchaseInput {
  organizationId: string;
  // The revision and price of the sale's snapshot, not the current ones.
  revisionId: string;
  priceId: string;
  quantity: number;
  // Billing's purchase id: the catalog purchase is recorded once per reference.
  reference: string;
}

export interface StartBillingSubscriptionInput {
  organizationId: string;
  revisionId: string;
  priceId: string;
  quantity: number;
  // Billing's subscription id: the catalog subscription is started once per reference.
  reference: string;
  periodStart: Date;
  periodEnd: Date;
}

// A customer's commercial state for the admin organizations list (#189): subscribed to a paid
// (billing-managed) offer, at risk (past due, or ending at its period end), or free.
export type CustomerCommerceStatus = 'SUBSCRIBED' | 'AT_RISK' | 'FREE';

export interface CustomerCommerce {
  organizationId: string;
  status: CustomerCommerceStatus;
  // The offer of the primary group, from a live subscription, else an active purchase.
  primaryOffer: { key: string; name: string } | null;
}

// The organizations of a status: these ones, or every organization but these ones (FREE).
export interface CustomerCommerceScope {
  organizationIds: string[];
  exclude: boolean;
}

export interface PaidSubscriptionLine {
  id: string;
  organizationId: string;
  endsAt: Date | null;
}

export interface PrimaryOfferLine {
  organizationId: string;
  key: string;
  name: string;
  origin: 'subscription' | 'purchase';
  since: Date;
}

// Cross-organization reads for the admin organizations list, never row by row.
export interface CustomerCommerceReader {
  // Billing-managed subscriptions not ended at `now`, of these organizations (all if undefined).
  paidSubscriptions(now: Date, organizationIds?: string[]): Promise<PaidSubscriptionLine[]>;
  // Live subscriptions and active purchases of the primary group's offers.
  primaryOffers(organizationIds: string[], now: Date): Promise<PrimaryOfferLine[]>;
}

// Billing's payment provider of an organization's paid subscriptions (apps/api bridge).
export interface SubscriptionProviders {
  providersOf(organizationId: string): Promise<{ subscriptionId: string; provider: string }[]>;
}

// The admin's view of a subscription (#215): its MRR and payment provider.
export interface AdminSubscriptionView extends SubscriptionView {
  // Paid (BILLING) and not ended: the price brought to a month; null otherwise.
  mrr: { currency: string; amount: number } | null;
  // The payment provider of a BILLING subscription; null otherwise.
  provider: string | null;
}

export interface AdminCommerceView extends Omit<OrganizationCatalogView, 'subscriptions'> {
  subscriptions: AdminSubscriptionView[];
}
