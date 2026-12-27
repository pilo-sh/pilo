import type { PageRequest, Positioned } from '@pilo/pagination';
import type { CatalogSettings } from '../domain/catalog-settings.js';
import type { Market } from '../domain/market.js';
import type { ProductGroup } from '../domain/product-group.js';
import type { ProductTranslation } from '../domain/product-translation.js';
import type {
  AllocationCadence,
  AllocationDefinition,
  AllocationState,
  AllocationToGrant,
  CancelTiming,
  CancellationReason,
  ChangeTiming,
  EntitlementGrant,
  EntitlementType,
  EntitlementValue,
  GroupSelection,
  PendingChange,
  ProductKind,
  Person,
  PriceInterval,
  PriceType,
  PurchaseStatus,
  SalesSubscriptionStatus,
  SubscriptionManagement,
  TranslationContent,
  Metadata,
  ProductVisibility,
  PriceState,
} from '../domain/catalog.types.js';
import type { ProductRevision } from '../domain/product-revision.js';
import type { Product } from '../domain/product.js';
import type { Price } from '../domain/price.js';
import type { Purchase } from '../domain/purchase.js';
import type { Subscription } from '../domain/subscription.js';

// Ports implemented by the infrastructure layer.

export interface ProductRepository {
  list(): Promise<Product[]>;
  findByKey(key: string): Promise<Product | null>;
  findById(id: string): Promise<Product | null>;
  // 'key_taken' when another product has the key.
  insert(product: Product, firstRevision: ProductRevision): Promise<'saved' | 'key_taken'>;
  save(product: Product): Promise<void>;
  // Whether a subscription or purchase ever referenced the product (across organizations).
  isSold(productId: string): Promise<boolean>;
  delete(productId: string): Promise<void>;
}

export interface ProductRevisionRepository {
  findById(id: string): Promise<ProductRevision | null>;
  findByNumber(productId: string, number: number): Promise<ProductRevision | null>;
  listForProduct(productId: string): Promise<ProductRevision[]>;
  // Publishes a new revision and makes it the product's current one atomically.
  publish(product: Product, revision: ProductRevision): Promise<void>;
  // Type of every entitlement key used in the catalog.
  entitlementTypes(): Promise<Map<string, EntitlementType>>;
}

export interface PriceRepository {
  findById(id: string): Promise<Price | null>;
  listForProduct(productId: string): Promise<Price[]>;
  insert(price: Price): Promise<void>;
  save(price: Price): Promise<void>;
}

export interface ProductGroupRepository {
  list(): Promise<ProductGroup[]>;
  findByKey(key: string): Promise<ProductGroup | null>;
  findById(id: string): Promise<ProductGroup | null>;
  insert(group: ProductGroup): Promise<'saved' | 'key_taken'>;
  save(group: ProductGroup): Promise<void>;
  hasProducts(groupId: string): Promise<boolean>;
  delete(groupId: string): Promise<void>;
}

export interface MarketRepository {
  list(): Promise<Market[]>;
  findByKey(key: string): Promise<Market | null>;
  findById(id: string): Promise<Market | null>;
  insert(market: Market): Promise<'saved' | 'key_taken'>;
  save(market: Market): Promise<void>;
}

export interface ProductTranslationRepository {
  listForRevisions(revisionIds: string[]): Promise<ProductTranslation[]>;
  // Creates or replaces the translation of a revision in a locale.
  put(translation: ProductTranslation): Promise<void>;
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
  products: Pick<ProductRepository, 'findById' | 'findByKey'>;
  revisions: Pick<ProductRevisionRepository, 'findById' | 'findByNumber'>;
  prices: Pick<PriceRepository, 'findById'>;
  groups: Pick<ProductGroupRepository, 'findById' | 'list'>;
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
  // The three lists of the runtime API, one page each, read in the query: up to `limit + 1`
  // rows after the request's place.
  // Subscriptions that have not ended, oldest first.
  liveSubscriptionsPage(request: PageRequest): Promise<Positioned<Subscription>[]>;
  // Purchases, oldest first.
  purchasesPage(request: PageRequest): Promise<Positioned<Purchase>[]>;
  // Allocations in force at `now` (current period, not expired), by period then by age.
  allocationsInForcePage(now: Date, request: PageRequest): Promise<Positioned<AllocationState>[]>;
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
  // Who holds the product at `now` (#218): live subscriptions and completed purchases by
  // revision and price, across organizations.
  productCustomerCounts(productId: string, now: Date): Promise<ProductCustomerCounts>;
  // Subscriptions not ended and completed purchases on these revisions, across organizations,
  // oldest first (a migration preview, #218).
  holdingsOfRevisions(
    revisionIds: string[],
  ): Promise<{ subscriptions: Subscription[]; purchases: Purchase[] }>;
  // Organizations holding a live autonomous subscription whose period ended at `now` or before,
  // the longest overdue first (the worker's sweep).
  organizationsWithDueSubscriptions(now: Date, limit: number): Promise<string[]>;
}

export interface PersonResolver {
  resolve(sessionToken: string): Promise<Person | null>;
}

export interface OrganizationMembership {
  // null when the account is not a member.
  permissions: string[] | null;
}

// What a Sales list is restricted to: a product, the organizations a search found.
export interface SalesScope {
  productId?: string;
  // Only these organizations (a search); undefined for every organization.
  organizationIds?: string[];
  // Created in [from, to) (#217).
  from?: Date;
  to?: Date;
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
  // An https URL, or a path relative to the API for an uploaded logo (ADR-026); null without one.
  logoUrl: string | null;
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
  productKey?: string;
  query?: string;
  // Created in [from, to).
  from?: Date;
  to?: Date;
  before?: string;
  limit?: number;
}

export interface SalesSubscriptionView extends SubscriptionView {
  status: SalesSubscriptionStatus;
  organization: OrganizationLabel;
  // The next renewal of an active or past due subscription.
  renewsAt: Date | null;
  graceEndsAt: Date | null;
  discount: SubscriptionDiscount | null;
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
  productKey?: string;
  query?: string;
  // Created in [from, to).
  from?: Date;
  to?: Date;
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
  // For the same product and search, whatever the status.
  counts: PurchaseSalesCounts;
}

export interface SalesSubscriptionPage {
  items: SalesSubscriptionView[];
  next: string | null;
  // For the same product and search, whatever the status.
  counts: SubscriptionSalesCounts;
}

// The organizations domain.
export interface OrganizationDirectory {
  // null when the organization does not exist or is deleted.
  membership(organizationId: string, accountId: string): Promise<OrganizationMembership | null>;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface ProductInput {
  entitlements: EntitlementGrant[];
  allocations: AllocationDefinition[];
}

export interface CreateProductInput extends ProductInput {
  key: string;
  kind: ProductKind;
  name: string;
  groupKey?: string | null;
  metadata?: Metadata;
  visibility?: ProductVisibility;
  // false: not offered until the admin activates it. Not part of the admin route's body.
  active?: boolean;
}

export interface PriceView {
  price: Price;
  market: Market | null;
}

export interface ProductView {
  product: Product;
  group: ProductGroup | null;
  revisions: ProductRevision[];
  translations: ProductTranslation[];
  prices: PriceView[];
}

// One product as a pricing page shows it: its current revision, resolved description and the
// prices resolved for the market.
export interface CatalogEntry {
  product: Product;
  group: ProductGroup | null;
  revision: ProductRevision;
  translation: ProductTranslation | null;
  prices: PriceView[];
}

// One page of a list only the organization's billing managers read.
export interface BillingPageInput {
  sessionToken: string;
  organizationId: string;
  page: PageRequest;
}

export interface BrowseCatalogInput {
  locale?: string;
  marketKey?: string;
}

export interface CreateProductGroupInput {
  key: string;
  name: string;
  selection: GroupSelection;
}

export interface UpdateProductGroupInput {
  groupKey: string;
  name?: string;
  defaultProduct?: { productKey: string; priceId: string } | null;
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
  productKey: string;
  revision: number;
  locale: string;
}

export interface AddPriceInput {
  productKey: string;
  marketKey?: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval?: PriceInterval | null;
  intervalCount?: number;
  trialDays?: number | null;
  metadata?: Metadata;
}

export interface MigrateRevisionInput {
  productKey: string;
  toRevision: number;
  fromRevisions: number[];
  effective: ChangeTiming;
}

// Live subscriptions (not ended at `now`) or completed purchases of one revision and price.
export interface ProductHoldingCount {
  kind: 'subscription' | 'purchase';
  revisionId: string;
  priceId: string;
  count: number;
  // Their quantities summed (seats, packs).
  quantity: number;
}

export interface ProductCustomerCounts {
  holdings: ProductHoldingCount[];
  // Distinct organizations holding each revision, through a subscription or a purchase.
  organizationsByRevision: { revisionId: string; organizations: number }[];
  // Live subscriptions with a change scheduled to each revision of the product.
  scheduledByRevision: { revisionId: string; subscriptions: number }[];
  // Distinct organizations holding the product.
  organizations: number;
}

// Admin: who holds a product, by revision and by price (#218).
export interface ProductCustomersView {
  product: Product;
  organizations: number;
  revisions: {
    revision: ProductRevision;
    subscriptions: number;
    purchases: number;
    organizations: number;
    scheduledSubscriptions: number;
  }[];
  prices: { price: Price; subscriptions: number; purchases: number; quantity: number }[];
}

// One subscription or purchase a migration would move (#218).
export interface MigrationMove {
  kind: 'subscription' | 'purchase';
  id: string;
  organization: OrganizationLabel;
  fromRevision: number;
  priceId: string;
  quantity: number;
  // Now for IMMEDIATE, the end of the subscription's period for NEXT_PERIOD.
  effectiveAt: Date;
  // The change already scheduled on the subscription (a plan change, an earlier migration),
  // which this migration replaces.
  replaces: PendingChange | null;
}

// What changes for the customers of one source revision: the entitlements and allocations that
// differ, null on the side that does not have them.
export interface RevisionDifference {
  fromRevision: number;
  entitlements: { key: string; from: EntitlementGrant | null; to: EntitlementGrant | null }[];
  allocations: {
    unit: string;
    cadence: AllocationCadence;
    from: AllocationDefinition | null;
    to: AllocationDefinition | null;
  }[];
}

// A migration as it would run now, written nowhere (#218).
export interface MigrationPreview {
  toRevision: number;
  effective: ChangeTiming;
  // Every subscription and purchase that would move.
  subscriptions: number;
  purchases: number;
  differences: RevisionDifference[];
  // The first MIGRATION_PREVIEW_MAX_MOVES of them, oldest first.
  moves: MigrationMove[];
  truncated: boolean;
}

export interface MigrationResult {
  subscriptions: number;
  purchases: number;
}

export interface SubscribeInput {
  organizationId: string;
  productKey: string;
  priceId: string;
  quantity?: number;
}

export interface ChangeSubscriptionInput {
  subscriptionId: string;
  productKey?: string;
  priceId?: string;
  quantity?: number;
  effective?: ChangeTiming;
}

export interface CancelSubscriptionInput {
  subscriptionId: string;
  effective: CancelTiming;
  // Why (#533), both optional.
  reason?: CancellationReason;
  comment?: string;
}

export interface SubscriptionView {
  subscription: Subscription;
  product: Product;
  revision: ProductRevision;
  price: PriceView;
  pendingChange: { product: Product; revision: ProductRevision; price: PriceView } | null;
}

export interface PurchaseView {
  purchase: Purchase;
  product: Product;
  revision: ProductRevision;
  price: PriceView;
}

// The active product of the instance's primary group, from a subscription or a purchase.
export interface PrimaryProduct {
  product: Product;
  revision: ProductRevision;
  origin: 'subscription' | 'purchase';
}

export interface OrganizationCatalogView {
  entitlements: Record<string, EntitlementValue>;
  primaryProduct: PrimaryProduct | null;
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

// A price as a checkout link describes it to the SaaS's app (ADR-017 § 4).
export interface OfferDescription {
  priceId: string;
  productId: string;
  productKey: string;
  // null: the product's default price.
  marketKey: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
  trialDays: number | null;
  // The product and the price are active.
  available: boolean;
}

// What billing may sell, as the catalog declares it now (billing keeps it as the sale's
// snapshot).
export type BillingSale =
  | {
      sellable: true;
      productId: string;
      productName: string;
      revisionId: string;
      priceId: string;
      type: PriceType;
      amount: number;
      currency: string;
      interval: PriceInterval | null;
      intervalCount: number;
      // The trial this organization gets: null when the price has none, or when it already had
      // a subscription to the product (one trial per organization and product).
      trialDays: number | null;
    }
  | {
      sellable: false;
      reason: 'PRICE_NOT_FOUND' | 'NOT_SELLABLE' | 'PRIVATE' | 'GROUP_ALREADY_ACTIVE';
    };

// A plan billing applies: the revision sold when billing knows it, otherwise the current
// revision of the price's product (a change made at the provider).
export interface BillingPlan {
  revisionId?: string;
  priceId: string;
  quantity: number;
}

export type BillingChange =
  | {
      allowed: true;
      productName: string;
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
        | 'PRIVATE'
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
  // The first period is a free trial ending then (#240).
  trialEndsAt?: Date | null;
}

// A customer's commercial state for the admin organizations list (#189): subscribed to a paid
// (billing-managed) product, at risk (past due, or ending at its period end), or free.
export type CustomerCommerceStatus = 'SUBSCRIBED' | 'AT_RISK' | 'FREE';

export interface CustomerCommerce {
  organizationId: string;
  status: CustomerCommerceStatus;
  // The product of the primary group, from a live subscription, else an active purchase.
  primaryProduct: { key: string; name: string } | null;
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

export interface PrimaryProductLine {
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
  // Live subscriptions and active purchases of the primary group's products.
  primaryProducts(organizationIds: string[], now: Date): Promise<PrimaryProductLine[]>;
}

// Billing's payment provider of an organization's paid subscriptions (apps/api bridge).
export interface SubscriptionProviders {
  providersOf(organizationId: string): Promise<{ subscriptionId: string; provider: string }[]>;
}

// The billing domain: the discounts of paid subscriptions, across organizations (apps/api
// bridge). Subscriptions without one are left out.
export interface SubscriptionDiscounts {
  discountsOf(subscriptionIds: string[]): Promise<SubscriptionDiscountLine[]>;
}

// A paid subscription's discount, as billing keeps it (ADR-017 § 3).
export interface SubscriptionDiscount {
  discountId: string;
  // The code typed at checkout.
  promotionCode: string | null;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  // Periods starting from then are billed in full; null: forever.
  endsAt: Date | null;
  // Whether it applies to the current period.
  active: boolean;
}

export interface SubscriptionDiscountLine extends SubscriptionDiscount {
  subscriptionId: string;
  // Billing's MRR after the discount; null once ended or when unknown.
  mrr: { currency: string; amount: number } | null;
}

// The admin's view of a subscription (#215): its MRR, payment provider and discount.
export interface AdminSubscriptionView extends SubscriptionView {
  // Paid (BILLING) and not ended: the price brought to a month, after its discount while it
  // applies; null otherwise.
  mrr: { currency: string; amount: number } | null;
  // The payment provider of a BILLING subscription; null otherwise.
  provider: string | null;
  discount: SubscriptionDiscount | null;
}

export interface AdminCommerceView extends Omit<OrganizationCatalogView, 'subscriptions'> {
  subscriptions: AdminSubscriptionView[];
}

// One run of the worker's sweep: organizations brought up to date, and those that failed (the
// next run tries them again).
export interface DueSubscriptionsSweep {
  synced: number;
  failed: { organizationId: string; error: unknown }[];
}

// A product as a payment provider is told about it, with every price of it (billing publishes
// the catalog to its provider through this, #437): the name and description buyers read, from
// the current revision's translation in the instance's default locale when it has one.
export interface PublicationDescription {
  productId: string;
  name: string;
  description: string | null;
  active: boolean;
  prices: PriceState[];
}

// Told when a product, one of its prices or what describes it changed: other domains that
// mirror the catalog elsewhere (billing, at its provider) follow. apps/api implements it.
export interface ProductChanges {
  productChanged(productId: string): Promise<void>;
}

// A product another domain drafts in the catalog (billing, from what a payment provider already
// sells): created not offered and without entitlements, for the admin to complete.
export interface DraftProductInput {
  key: string;
  name: string;
  // One of the catalog's kinds; refused otherwise.
  kind: string;
}

export type DraftProductResult =
  | { created: true; productId: string; key: string }
  | { created: false; reason: 'KEY_TAKEN' | 'INVALID' };

export interface DraftPriceInput {
  productId: string;
  // null: the default price.
  marketKey: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
}

export type DraftPriceResult =
  | { added: true; priceId: string }
  | {
      added: false;
      reason: 'PRODUCT_NOT_FOUND' | 'MARKET_NOT_FOUND' | 'CADENCE_TAKEN' | 'INVALID';
    };
