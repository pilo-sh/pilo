import type { PageRequest, Positioned } from '@pilo/pagination';
import type { BillingPurchase } from '../domain/billing-purchase.js';
import type { BillingSubscription } from '../domain/billing-subscription.js';
import type { ScheduledAction } from '../domain/scheduled-action.js';
import type { BillingSettings } from '../domain/billing-settings.js';
import type { Checkout } from '../domain/checkout.js';
import type { CheckoutLink } from '../domain/checkout-link.js';
import type {
  BillingCustomerState,
  BillingProviderName,
  CheckoutMode,
  CheckoutStatus,
  Cancellation,
  ProviderSubscription,
  ComparablePrice,
  ProviderCheckout,
  WebhookEventKind,
  ProviderMode,
  ProviderConfigurationStatus,
  WebhookSource,
  WebhookEventStatus,
  CatalogPlan,
  PlanChangeTiming,
  CancellationTiming,
  RevenueEntryKind,
  RevenueEntryState,
  DiscountDuration,
  DiscountState,
  PromotionCodeState,
  RedemptionState,
  RedemptionUsage,
  CheckoutLinkRefusal,
  PromotionCodeRefusal,
  PriceNotPublishableReason,
  ImportedProductState,
  ImportOutcome,
  PriceImportRefusal,
  ProviderCatalogPrice,
  ProviderCatalogProduct,
  ProviderCatalogProductDetails,
  ProviderPriceStatus,
  PriceTaxBehavior,
  ProductTaxCodeState,
  ProviderPrice,
  ProviderPriceTaxBehavior,
  ProviderProductState,
  ProviderTaxCode,
  ProviderTaxStatus,
  PublicationOutcome,
  SaleTax,
  TaxHandling,
  InvoiceIssuer,
} from '../domain/billing.types.js';
import type {
  ANALYTICS_INTERVALS,
  ANALYTICS_PERIODS,
  ORGANIZATION_RANKINGS,
} from './billing.constants.js';
import type { PriceMapping } from '../domain/price-mapping.js';
import type { Discount } from '../domain/discount.js';
import type { PromotionCode } from '../domain/promotion-code.js';
import type { ProviderConfiguration } from '../domain/provider-configuration.js';
import type { WebhookEvent } from '../domain/webhook-event.js';

// Ports implemented by the infrastructure layer.

export interface ProviderConfigurationRepository {
  active(): Promise<ProviderConfiguration | null>;
  findById(id: string): Promise<ProviderConfiguration | null>;
  // Active or not: an inactive configuration still receives its customers' events.
  findByKey(key: string): Promise<ProviderConfiguration | null>;
  // The configurations a webhook's address names, whatever their application (#464): a key is
  // unique within its application only, so several may answer. Read only.
  findPresented(key: string): Promise<PresentedProviderConfiguration[]>;
  // Inserts the configuration as the active one; the previous one is deactivated, never deleted.
  activate(configuration: ProviderConfiguration, now: Date): Promise<'saved' | 'key_taken'>;
  // Every configuration, retired ones included, newest first.
  list(): Promise<ProviderConfiguration[]>;
  // Saves a disconnection, a retirement or a tax handling.
  save(configuration: ProviderConfiguration): Promise<void>;
  // The financial relations still using a configuration (ADR-009).
  usage(id: string): Promise<ProviderConfigurationUsage>;
}

export interface ProviderConfigurationUsage {
  // Not ended: active or past due, renewed by the provider.
  subscriptions: number;
  // Still payable at the provider (PENDING).
  checkouts: number;
}

export interface BillingSettingsRepository {
  get(): Promise<BillingSettings>;
  save(settings: BillingSettings): Promise<void>;
}

export interface PriceMappingRepository {
  list(providerConfigurationId: string): Promise<PriceMapping[]>;
  find(catalogPriceId: string, providerConfigurationId: string): Promise<PriceMapping | null>;
  // The catalog prices billed with this provider price (identical prices may share one): the
  // current mappings first, then the ones a later mapping replaced, so that a subscription still
  // billed with a replaced provider price keeps its catalog price (#437).
  findByExternal(providerConfigurationId: string, externalPriceId: string): Promise<PriceMapping[]>;
  // Replaces the mapping of this catalog price for this configuration; the provider price it
  // replaces, when another one, is kept as a retired mapping.
  put(mapping: PriceMapping): Promise<void>;
  // What the provider's price of a mapping says about tax, once Pilo read it.
  saveTaxBehavior(
    catalogPriceId: string,
    providerConfigurationId: string,
    taxBehavior: ProviderPriceTaxBehavior,
  ): Promise<void>;
  // false when there was none.
  delete(catalogPriceId: string, providerConfigurationId: string): Promise<boolean>;
}

// The provider products Pilo created for catalog products (#437), per configuration. A product
// the admin made at the provider is never recorded here, and so never changed.
export interface ProviderProductRepository {
  find(
    catalogProductId: string,
    providerConfigurationId: string,
  ): Promise<ProviderProductState | null>;
  // Of one configuration, or of every one.
  list(providerConfigurationId?: string): Promise<ProviderProductState[]>;
  // In every configuration.
  listForProduct(catalogProductId: string): Promise<ProviderProductState[]>;
  put(product: ProviderProductState): Promise<void>;
}

// The catalog products that provider products were imported into (#437), per configuration.
// Never a product Pilo created: those are in ProviderProductRepository.
export interface ImportedProductRepository {
  find(
    providerConfigurationId: string,
    externalProductId: string,
  ): Promise<ImportedProductState | null>;
  list(providerConfigurationId: string): Promise<ImportedProductState[]>;
  // The stored row: the existing one when another import recorded the provider product first.
  claim(product: ImportedProductState): Promise<ImportedProductState>;
  delete(providerConfigurationId: string, externalProductId: string): Promise<void>;
}

// Product tax codes (#437): the application's default for a provider, and one product's own.
export interface ProductTaxCodeRepository {
  list(provider: BillingProviderName): Promise<ProductTaxCodeState[]>;
  // `catalogProductId` null: the default.
  find(
    provider: BillingProviderName,
    catalogProductId: string | null,
  ): Promise<ProductTaxCodeState | null>;
  put(code: ProductTaxCodeState): Promise<void>;
  delete(provider: BillingProviderName, catalogProductId: string | null): Promise<void>;
}

export interface WebhookEventRepository {
  // 'duplicate' when this provider event was already received for this configuration.
  insert(event: WebhookEvent): Promise<'saved' | 'duplicate'>;
  findById(id: string): Promise<WebhookEvent | null>;
  // The stored event for this provider event and configuration, as `insert` deduplicates them.
  findByExternalId(
    providerConfigurationId: string,
    externalEventId: string,
  ): Promise<WebhookEvent | null>;
  save(event: WebhookEvent): Promise<void>;
  list(filter: { status?: WebhookEventStatus; limit: number }): Promise<WebhookEvent[]>;
}

// What the provider says about a webhook it signed, with the adapter's translation into
// Pilo's meaning (`kind`), so that no provider event name reaches the handlers.
export interface ProviderEvent {
  id: string;
  type: string;
  kind: WebhookEventKind | null;
  externalObjectId: string | null;
}

// One organization's sales, read and changed under a lock on the organization (billing).
export interface OrganizationSales {
  customer(providerConfigurationId: string): Promise<BillingCustomerState | null>;
  // The stored customer: the existing one when another checkout created it concurrently.
  insertCustomer(customer: BillingCustomerState): Promise<BillingCustomerState>;
  insertCheckout(checkout: Checkout): Promise<void>;
  saveCheckout(checkout: Checkout): Promise<void>;
  findCheckout(id: string): Promise<Checkout | null>;
  findCheckoutBySession(
    providerConfigurationId: string,
    externalSessionId: string,
  ): Promise<Checkout | null>;
  purchaseOfCheckout(checkoutId: string): Promise<BillingPurchase | null>;
  insertPurchase(purchase: BillingPurchase): Promise<void>;
  savePurchase(purchase: BillingPurchase): Promise<void>;
  subscriptionOfCheckout(checkoutId: string): Promise<BillingSubscription | null>;
  findSubscription(id: string): Promise<BillingSubscription | null>;
  findSubscriptionByExternal(
    providerConfigurationId: string,
    externalSubscriptionId: string,
  ): Promise<BillingSubscription | null>;
  listSubscriptions(): Promise<BillingSubscription[]>;
  // One page of that list, oldest first, read in the query: up to `limit + 1` subscriptions
  // after the request's place.
  subscriptionsPage(request: PageRequest): Promise<Positioned<BillingSubscription>[]>;
  insertSubscription(subscription: BillingSubscription): Promise<void>;
  saveSubscription(subscription: BillingSubscription): Promise<void>;
  // false when an action with the same deduplication key exists.
  insertAction(action: ScheduledAction): Promise<boolean>;
  findAction(id: string): Promise<ScheduledAction | null>;
  pendingActions(billingSubscriptionId: string): Promise<ScheduledAction[]>;
  saveAction(action: ScheduledAction): Promise<void>;
  // Appends to the revenue journal; an entry whose deduplication key exists is skipped.
  recordRevenue(entries: RevenueEntryState[]): Promise<void>;
  // Locks a discount and its code until the end of the transaction, and counts their paid and
  // pending redemptions across organizations; null when either is gone.
  lockPromotion(discountId: string, promotionCodeId: string): Promise<LockedPromotion | null>;
  // Holds a place for a pending checkout. Saving the checkout settles it: kept as redeemed once
  // paid, released once failed or expired.
  insertRedemption(redemption: RedemptionState): Promise<void>;
}

export interface LockedPromotion {
  discount: DiscountState;
  code: PromotionCodeState;
  usage: RedemptionUsage;
}

// A paid subscription whose renewal failed, while its grace runs (admin's Sales list).
export interface PastDueSubscription {
  organizationId: string;
  catalogSubscriptionId: string;
  // When the grace planned after the failure ends; null when none is pending.
  graceEndsAt: Date | null;
}

// The admin's Sales list of checkouts: across organizations, newest first.
export interface CheckoutSalesCriteria {
  status?: CheckoutStatus;
  // Restricted to these organizations (a search); none matches an empty list.
  organizationIds?: string[];
  // Created in [from, to) (#217).
  from?: Date;
  to?: Date;
  // Older than this checkout id (the cursor).
  before?: string;
  limit: number;
}

// What a Sales list of checkouts and its counts are restricted to.
export type CheckoutSalesScope = Pick<CheckoutSalesCriteria, 'organizationIds' | 'from' | 'to'>;

export interface CheckoutSalesCounts {
  pending: number;
  paid: number;
  failed: number;
  expired: number;
}

export interface ListSalesCheckoutsInput {
  status?: CheckoutStatus;
  // Finds organizations like the admin organizations list.
  query?: string;
  // Created in [from, to).
  from?: Date;
  to?: Date;
  before?: string;
  limit?: number;
}

export interface SalesCheckoutView {
  checkout: Checkout;
  organization: CustomerLabel;
}

export interface SalesCheckoutPage {
  items: SalesCheckoutView[];
  next: string | null;
  // For the same search, whatever the status filter.
  counts: CheckoutSalesCounts;
}

export interface SalesStore {
  forOrganization<T>(
    organizationId: string,
    work: (sales: OrganizationSales) => Promise<T>,
  ): Promise<T>;
  // Cross-organization read for the worker, which only knows the provider's subscription.
  organizationOfSubscription(
    providerConfigurationId: string,
    externalSubscriptionId: string,
  ): Promise<string | null>;
  // Cross-organization read for the admin: every past due subscription known to the catalog.
  pastDueSubscriptions(): Promise<PastDueSubscription[]>;
  // Cross-organization reads for the admin's Sales list of checkouts.
  salesCheckouts(criteria: CheckoutSalesCriteria): Promise<Checkout[]>;
  salesCheckoutCounts(scope: CheckoutSalesScope): Promise<CheckoutSalesCounts>;
  // Cross-organization read for the admin: the discounted ones among these catalog
  // subscriptions.
  discountedSubscriptions(catalogSubscriptionIds: string[]): Promise<DiscountedSubscription[]>;
  // Cross-organization read for the worker, which only knows the provider's session.
  organizationOfSession(
    providerConfigurationId: string,
    externalSessionId: string,
  ): Promise<string | null>;
}

// A payment provider, as Pilo uses it (ADR-009 § 9): the journeys Pilo supports, never
// an imagined union of every provider. D1 needs these; checkouts, subscriptions, refunds and
// the portal come with D2 to D5.
export interface BillingProvider {
  // The account behind the API secret, once the key holds every permission Pilo uses but
  // the webhook endpoints'; throws ProviderCredentialsRejectedError or
  // ProviderCredentialsInsufficientError.
  verifyCredentials(): Promise<ProviderAccount>;
  // Registers `url` to receive the events Pilo handles; returns the endpoint and its signing
  // secret (given once). Throws WebhookUrlRejectedError, or ProviderCredentialsInsufficientError
  // when the key may not manage webhook endpoints.
  createWebhookEndpoint(
    url: string,
    key: string,
  ): Promise<{ externalEndpointId: string; secret: string }>;
  // Removes an endpoint Pilo created; an endpoint already gone is not an error.
  deleteWebhookEndpoint(externalEndpointId: string): Promise<void>;
  // The SaaS's end customer at the provider.
  createCustomer(input: {
    organizationId: string;
    email: string | null;
  }): Promise<{ externalCustomerId: string }>;
  // The provider's coupon for a discount Pilo validated (ADR-017 § 2): created once in the
  // account, marked as Pilo's, and found again when it exists. Throws
  // ProviderCredentialsInsufficientError when the key may not write coupons.
  ensureCoupon(discount: DiscountState): Promise<{ externalCouponId: string }>;
  // What the provider says about tax on the account (#437), asked before `provider_tax` is
  // accepted. UNKNOWN when the provider has no such answer. Throws
  // ProviderCredentialsInsufficientError when the key may not read it.
  taxStatus(): Promise<ProviderTaxStatus>;
  // The product tax codes this adapter knows, for the admin to choose from: no call is made.
  taxCodes(): ProviderTaxCode[];
  // Whether a product tax code is one the provider may take (`valid`), and whether a product
  // carrying it may be sold with the provider as merchant of record. No call is made: the
  // provider still refuses a code it does not know (ProductTaxCodeInvalidError).
  taxCodeSupport(taxCode: string): { valid: boolean; merchantOfRecordEligible: boolean };
  // The provider's product of a catalog product and its price of a catalog price (#437):
  // created once in the account, marked as Pilo's with the catalog ids, and found again when
  // the call is repeated or a previous attempt stopped halfway. The product follows the name,
  // description and tax code given. Never returns nor changes an object Pilo did not create.
  // Throws ProviderCredentialsInsufficientError (products, prices),
  // PriceNotRepresentableError, ProductTaxCodeInvalidError or ProviderObjectConflictError.
  ensureProductAndPrice(
    publication: ProviderPublication,
  ): Promise<{ externalProductId: string; externalPriceId: string }>;
  // Brings a product Pilo created to what the catalog says now; one that is not Pilo's, or
  // gone, is left alone.
  updateProduct(update: ProviderProductUpdate): Promise<void>;
  // Offers or withdraws a price Pilo created (the catalog's `active`); one that is not Pilo's,
  // or gone, is left alone. Subscriptions already billed with it are never affected.
  setPriceActive(input: {
    externalPriceId: string;
    catalogPriceId: string;
    active: boolean;
  }): Promise<void>;
  // A payment session (a one-time price) or a subscription session (a recurring one);
  // `reference` is Pilo's checkout id. The coupon, when given, is the only discount: the
  // provider's own promotion-code field stays off. `tax` is the configuration's tax handling:
  // the adapter asks the provider for what it means and nothing else.
  createCheckout(
    input: ProviderCheckoutRequest,
  ): Promise<{ externalSessionId: string; url: string }>;
  // The session as it stands now.
  retrieveCheckout(externalSessionId: string): Promise<ProviderCheckout>;
  // The subscription as it stands now.
  retrieveSubscription(externalSubscriptionId: string): Promise<ProviderSubscription>;
  // A short-lived session of the provider's customer portal (payment methods, invoices, billing
  // details, cancellation), configured by Pilo: never plan changes.
  createPortalSession(input: {
    externalCustomerId: string;
    returnUrl: string;
    cancellation: CancellationTiming;
  }): Promise<{ url: string }>;
  // Asks the provider to bill another price or quantity: now (prorated, applied once paid) or
  // at the renewal.
  changeSubscription(
    externalSubscriptionId: string,
    change: { externalPriceId: string; quantity: number; timing: PlanChangeTiming },
  ): Promise<void>;
  // Asks the provider to end it, at the end of the paid period or now; returns its new state.
  // `cancellation`: why, passed on to the provider (#533).
  cancelSubscription(
    externalSubscriptionId: string,
    timing: { atPeriodEnd: boolean },
    cancellation?: Cancellation | null,
  ): Promise<ProviderSubscription>;
  // Asks the provider to keep a subscription set to end at the end of its period (#520).
  resumeSubscription(externalSubscriptionId: string): Promise<ProviderSubscription>;
  // null when the provider has no such price.
  retrievePrice(externalPriceId: string): Promise<ProviderPrice | null>;
  // One page of the products the account holds, each with its prices, whoever made them (#437):
  // read only, in the provider's own order, `after` being the last product of the previous
  // page. Throws ProviderCredentialsInsufficientError (products, prices).
  listCatalog(page: { limit: number; after: string | null }): Promise<ProviderCatalogPage>;
  // One price of the account with its product, described like the list does; null when the
  // provider has no such price. Throws ProviderCredentialsInsufficientError (products, prices).
  retrieveCatalogPrice(externalPriceId: string): Promise<ProviderCatalogEntry | null>;
  // Throws WebhookSignatureError when the signature does not match. Each provider reads its own
  // signature header.
  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): Promise<ProviderEvent>;
}

export interface ProviderCheckoutRequest {
  mode: CheckoutMode;
  externalCustomerId: string;
  externalPriceId: string;
  externalCouponId: string | null;
  quantity: number;
  // Days of free trial before the first paid period (subscriptions only); null: none.
  trialDays: number | null;
  reference: string;
  successUrl: string;
  cancelUrl: string;
  tax: TaxHandling;
  // One-time checkouts only: ask for an invoice once paid, issued with these details (#509);
  // null: none.
  invoice: InvoiceIssuer | null;
}

export interface ProviderCatalogPage {
  products: ProviderCatalogProduct[];
  // The place the next page starts after; null on the last page.
  next: string | null;
}

export interface ProviderCatalogEntry {
  product: ProviderCatalogProductDetails;
  price: ProviderCatalogPrice;
}

// What Pilo asks a provider to hold for one catalog price (#437).
export interface ProviderPublication {
  catalogProductId: string;
  catalogPriceId: string;
  // As buyers read them at the provider.
  name: string;
  description: string | null;
  // How the provider classifies the product for tax; null: its own default.
  taxCode: string | null;
  price: ComparablePrice;
  // `unspecified`: the price says nothing about tax.
  taxBehavior: ProviderPriceTaxBehavior;
}

export interface ProviderProductUpdate {
  externalProductId: string;
  catalogProductId: string;
  active: boolean;
  // What the catalog says of the product; null once the catalog no longer has it.
  details: { name: string; description: string | null; taxCode: string | null } | null;
}

// A provider configuration's secrets, decrypted only to build its adapter for one call.
export interface ProviderCredentials {
  apiSecret: string;
  webhookSecret: string;
}

// The providers Pilo knows, by name; each is used through its adapter, built for one
// account's secrets.
export interface BillingProvidersRegistry {
  supports(provider: string): provider is BillingProviderName;
  create(provider: BillingProviderName, credentials: ProviderCredentials): BillingProvider;
}

// The catalog domain.
// Discounts and their promotion codes (ADR-017), instance data like price mappings.
export interface DiscountRepository {
  // Newest first, archived ones included.
  list(): Promise<Discount[]>;
  find(id: string): Promise<Discount | null>;
  insert(discount: Discount): Promise<void>;
  save(discount: Discount): Promise<void>;
  // Every discount's codes, oldest first.
  codes(discountIds: string[]): Promise<PromotionCode[]>;
  findCode(id: string): Promise<PromotionCode | null>;
  // 'code_taken' when a code with the same text, without case, exists.
  insertCode(code: PromotionCode): Promise<'saved' | 'code_taken'>;
  saveCode(code: PromotionCode): Promise<void>;
  // The code a buyer typed, compared without case.
  findCodeByText(code: string): Promise<PromotionCode | null>;
  // Redemptions of these discounts and of their codes, by id; none counts as zero.
  redemptions(discountIds: string[]): Promise<Map<string, RedemptionCounts>>;
  // The provider's coupon of a discount in one configuration (ADR-017 § 2).
  coupon(discountId: string, providerConfigurationId: string): Promise<string | null>;
  // The stored coupon: the existing one when a concurrent checkout stored one first.
  insertCoupon(mapping: CouponMappingState): Promise<string>;
}

export interface CouponMappingState {
  id: string;
  discountId: string;
  providerConfigurationId: string;
  externalCouponId: string;
  createdAt: Date;
}

export interface DiscountView {
  discount: Discount;
  codes: PromotionCode[];
  // Of the discount and of each code, by id; none counts as zero.
  redemptions: Map<string, RedemptionCounts>;
}

export interface PromotionCodeView {
  code: PromotionCode;
  redemptions: RedemptionCounts;
}

export interface CreateDiscountInput {
  name: string;
  percentOff?: number;
  amountOff?: number;
  currency?: string;
  duration: DiscountDuration;
  durationMonths?: number;
  productIds?: string[];
  maxRedemptions?: number;
  expiresAt?: Date;
}

export interface CreatePromotionCodeInput {
  discountId: string;
  code: string;
  maxRedemptions?: number;
  expiresAt?: Date;
}

// A catalog price as a checkout link describes it (ADR-017 § 4).
export interface CatalogOffer {
  priceId: string;
  productId: string;
  productKey: string;
  // null: the product's default price.
  marketKey: string | null;
  type: 'recurring' | 'one_time';
  // Minor units, for one unit.
  amount: number;
  currency: string;
  interval: 'month' | 'year' | null;
  intervalCount: number;
  // The price's free trial (#240): a former subscriber of the product starts paid.
  trialDays: number | null;
  // The product and the price are active: a checkout may still be refused for the
  // organization (a product of its group already active, for example).
  available: boolean;
}

export interface CatalogOffers {
  // null when the price does not exist.
  describe(priceId: string): Promise<CatalogOffer | null>;
}

export interface CheckoutLinkRepository {
  // Newest first, archived ones included.
  list(): Promise<CheckoutLink[]>;
  find(id: string): Promise<CheckoutLink | null>;
  findByToken(token: string): Promise<CheckoutLink | null>;
  insert(link: CheckoutLink): Promise<void>;
  save(link: CheckoutLink): Promise<void>;
}

export interface CheckoutLinkView {
  link: CheckoutLink;
  // The text of its promotion code.
  promotionCode: string | null;
  // The link in the SaaS's app, from checkoutLinkUrlTemplate; null without it.
  url: string | null;
}

export interface CreateCheckoutLinkInput {
  name: string;
  priceId: string;
  quantity?: number;
  promotionCodeId?: string;
  successUrlTemplate?: string;
  cancelUrlTemplate?: string;
  expiresAt?: Date;
}

// What the SaaS's app shows for a link, and whether it may start a checkout now.
export interface ResolvedCheckoutLink {
  link: CheckoutLink;
  // null when the price no longer exists.
  offer: CatalogOffer | null;
  promotionCode: string | null;
  // The discount the code applies; null without a code.
  discount: DiscountState | null;
  // Minor units for the link's quantity, before and after the discount; null without an offer.
  subtotal: number | null;
  discountAmount: number;
  total: number | null;
  refusal: CheckoutLinkRefusal | null;
  // Why its code is refused, when refusal is PROMOTION_CODE_INVALID.
  promotionCodeRefusal: PromotionCodeRefusal | null;
}

// The catalog products that exist among these ids (a discount may name only those).
export interface CatalogProducts {
  existing(productIds: string[]): Promise<string[]>;
  // Every price of these products, archived ones included (#543).
  priceIds(productIds: string[]): Promise<string[]>;
}

export interface CatalogPrices {
  // null when the price does not exist.
  find(priceId: string): Promise<ComparablePrice | null>;
}

// A catalog product as a provider is told about it (#437), with every price of it.
export interface PublishableProduct {
  productId: string;
  // As buyers read them: the description in the catalog's default locale, when it has one.
  name: string;
  description: string | null;
  active: boolean;
  prices: PublishablePrice[];
}

export interface PublishablePrice extends ComparablePrice {
  priceId: string;
}

// The catalog, read through its public use cases (apps/* bridges): billing never reads its
// tables.
export interface CatalogPublications {
  // null when the price does not exist.
  productOfPrice(priceId: string): Promise<PublishableProduct | null>;
  // null when the product does not exist.
  product(productId: string): Promise<PublishableProduct | null>;
  products(): Promise<PublishableProduct[]>;
}

// The catalog, written through its own use cases (apps/api bridge) when what a provider already
// sells is imported (#437): every rule of the catalog applies, and what it refuses is answered
// as a reason. A product is created not offered and without entitlements.
export interface CatalogDrafts {
  // The field of such a price the catalog refuses; null when it can hold it.
  priceRefusal(price: ComparablePrice): CatalogPriceField | null;
  // null when the product does not exist.
  product(productId: string): Promise<{ productId: string; key: string } | null>;
  createProduct(input: {
    key: string;
    name: string;
    kind: string;
  }): Promise<
    | { created: true; productId: string; key: string }
    | { created: false; reason: 'KEY_TAKEN' | 'INVALID' }
  >;
  // `marketKey` null: the product's default price.
  addPrice(input: { productId: string; marketKey: string | null; price: ComparablePrice }): Promise<
    | { added: true; priceId: string }
    | {
        added: false;
        reason: 'PRODUCT_NOT_FOUND' | 'MARKET_NOT_FOUND' | 'CADENCE_TAKEN' | 'INVALID';
      }
  >;
  // Takes back a product created a moment ago, with its prices (never one that was sold).
  discardProduct(productId: string): Promise<void>;
  // Stops offering a price created a moment ago.
  withdrawPrice(priceId: string): Promise<void>;
}

export type CatalogPriceField = 'amount' | 'currency' | 'interval' | 'intervalCount';

// What the catalog would sell an organization now.
export type CatalogSale =
  | {
      sellable: true;
      productId: string;
      productName: string;
      revisionId: string;
      priceId: string;
      type: 'recurring' | 'one_time';
      amount: number;
      currency: string;
      // A recurring price's billing interval (null: one-time).
      interval: 'month' | 'year' | null;
      intervalCount: number;
      // The free trial this organization gets (#240); null: none.
      trialDays: number | null;
    }
  | { sellable: false; reason: string };

// The API side: what may be sold.
export interface CatalogSales {
  // viaLink: the sale starts from a checkout link, the only way to buy a private product.
  prepare(organizationId: string, priceId: string, viaLink: boolean): Promise<CatalogSale>;
  // Whether the catalog subscription billed under `reference` may move to this plan.
  prepareChange(input: {
    organizationId: string;
    reference: string;
    priceId: string;
    quantity?: number;
  }): Promise<CatalogChange>;
}

export type CatalogChange =
  | {
      allowed: true;
      productName: string;
      revisionId: string;
      priceId: string;
      quantity: number;
      isUpgrade: boolean;
      timing: PlanChangeTiming;
    }
  | { allowed: false; reason: string };

// The worker side: what billing confirmed becomes catalog ownership. Each call is idempotent
// per reference (a billing purchase or subscription id).
export interface CatalogFulfilment {
  startSubscription(input: {
    organizationId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference: string;
    periodStart: Date;
    periodEnd: Date;
    // Its first period is a free trial ending then (#240).
    trialEndsAt: Date | null;
  }): Promise<{ subscriptionId: string }>;
  advanceSubscription(input: {
    organizationId: string;
    reference: string;
    periodStart: Date;
    periodEnd: Date;
    // The plan of the new period, when it changed at the renewal.
    plan?: CatalogPlan;
  }): Promise<void>;
  // A change within the paid period: applied now with its allocation differential.
  changeSubscription(input: {
    organizationId: string;
    reference: string;
    plan: CatalogPlan;
  }): Promise<void>;
  endSubscription(input: { organizationId: string; reference: string }): Promise<void>;
  record(input: {
    organizationId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference: string;
  }): Promise<{ purchaseId: string }>;
}

// The identity and organizations domains.
export interface Person {
  accountId: string;
  email: string;
  hasAccess: boolean;
}

export interface PersonResolver {
  resolve(sessionToken: string): Promise<Person | null>;
}

// How the admin's Sales list names an organization.
export interface CustomerLabel {
  id: string;
  // null for a PERSONAL organization.
  name: string | null;
  ownerEmail: string | null;
  // An https URL, or a path relative to the API for an uploaded logo (ADR-026); null without one.
  logoUrl: string | null;
}

// The organizations domain, for the admin's Sales list of checkouts (apps/api bridge).
export interface CustomerDirectory {
  // Ids of the organizations a query finds (an id, an owner's email or part of a name), at most
  // `limit`.
  search(query: string, limit: number): Promise<string[]>;
  labels(organizationIds: string[]): Promise<CustomerLabel[]>;
}

export interface OrganizationDirectory {
  // null when the organization does not exist; permissions null when not a member.
  membership(
    organizationId: string,
    accountId: string,
  ): Promise<{ permissions: string[] | null } | null>;
}

export type Clock = () => Date;

// Use case inputs and results.

// The provider account behind a key.
export interface ProviderAccount {
  externalAccountId: string;
  accountName: string | null;
  livemode: boolean;
}

// One key, and either the instance's public base URL (Pilo creates the webhook endpoint) or
// the signing secret of an endpoint the admin registered (ADR-016). Without `key`, Pilo
// chooses one.
export interface ConfigureProviderInput {
  key?: string;
  provider: string;
  apiSecret: string;
  webhookSecret?: string;
  publicBaseUrl?: string;
}

// The tax handling of the active configuration, as the admin reads it (#437).
export interface TaxHandlingView extends SaleTax {
  providerConfigurationId: string;
  // What the provider says about tax on the account now.
  provider: ProviderTaxStatus;
  // Mapped prices that say something else about tax than the setting requires: they cannot be
  // sold until they are published again.
  conflictingPriceIds: string[];
}

export interface SetTaxHandlingInput {
  taxHandling: TaxHandling;
  // Required with a tax handling, absent with `none`.
  priceTaxBehavior?: PriceTaxBehavior | null;
  // Publish again the mapped prices that carry another tax behaviour.
  republish?: boolean;
}

// The product tax codes of the active configuration's provider (#437).
export interface ProductTaxCodesView {
  provider: BillingProviderName;
  defaultTaxCode: string | null;
  products: { productId: string; taxCode: string }[];
  // The codes the adapter knows, for the admin to choose from.
  known: ProviderTaxCode[];
}

// What publishing one catalog price did (#437).
export interface PricePublication {
  catalogPriceId: string;
  catalogProductId: string;
  outcome: PublicationOutcome;
  // The mapping the price has now; null when it has none.
  mapping: PriceMapping | null;
  // Why a price was SKIPPED.
  reason: PriceNotPublishableReason | null;
  // Why a price FAILED: the error a single publication would have answered.
  error: unknown;
}

// Where and how a price is published.
export interface PublicationContext {
  configuration: ProviderConfiguration;
  provider: BillingProvider;
  // The tax handling the price is published for: the configuration's, or the one it moves to.
  tax: SaleTax;
  // Give a price the admin linked by hand a counterpart Pilo creates (a change of tax
  // handling); otherwise such a price is left as the admin linked it.
  replaceManual: boolean;
  now: Date;
}

export interface PublicationStores {
  mappings: PriceMappingRepository;
  products: ProviderProductRepository;
  taxCodes: ProductTaxCodeRepository;
}

export interface PublicationReport {
  items: PricePublication[];
}

export interface PublishInput {
  // One catalog product's prices; every product's when absent.
  productId?: string;
}

// A provider's price as the admin reads it before importing (#437).
export interface ProviderCatalogPriceView extends ProviderCatalogPrice {
  status: ProviderPriceStatus;
  // The catalog prices mapped to it (identical prices may share one), with their product.
  linkedTo: { catalogPriceId: string; catalogProductId: string | null }[];
  importable: boolean;
  // Why it is not importable.
  reason: PriceImportRefusal | null;
}

export interface ProviderCatalogProductView extends ProviderCatalogProductDetails {
  // The catalog product it was imported into, or that Pilo published it for; null: none yet.
  catalogProductId: string | null;
  // Whether its tax code may be sold with the provider as merchant of record.
  merchantOfRecordEligible: boolean;
  prices: ProviderCatalogPriceView[];
}

export interface ProviderCatalogView {
  items: ProviderCatalogProductView[];
  next: string | null;
}

export interface ImportSelection {
  externalProductId: string;
  // The key of the catalog product to create; derived from the provider's name when absent.
  // Ignored when the provider product has a catalog product already.
  productKey?: string;
  // Its catalog kind, likewise.
  kind?: string;
  prices: { externalPriceId: string; marketKey?: string | null }[];
}

export interface ImportInput {
  products: ImportSelection[];
}

// What importing one provider price did (#437).
export interface PriceImport {
  externalProductId: string;
  externalPriceId: string;
  outcome: ImportOutcome;
  // Why a price was SKIPPED.
  reason: PriceImportRefusal | null;
  catalogProductId: string | null;
  catalogPriceId: string | null;
  mapping: PriceMapping | null;
  // Why a price FAILED.
  error: unknown;
}

// A provider product of the request that has a catalog product once it ends.
export interface ProductImport {
  externalProductId: string;
  catalogProductId: string;
  productKey: string;
  // Created by this request: not offered, for the admin to complete.
  created: boolean;
  // The provider product's tax code, and whether it is now the catalog product's own.
  taxCode: string | null;
  taxCodeRecorded: boolean;
  merchantOfRecordEligible: boolean;
}

export interface ImportReport {
  items: PriceImport[];
  products: ProductImport[];
}

export interface SyncProviderProductJob {
  catalogProductId: string;
}

export interface ProviderView {
  configured: boolean;
  id: string | null;
  key: string | null;
  // To register at the provider, on the instance's own host.
  webhookPath: string | null;
  // The full address registered at the provider; null when registered by hand or unknown.
  webhookUrl: string | null;
  provider: BillingProviderName | null;
  mode: ProviderMode | null;
  externalAccountId: string | null;
  accountName: string | null;
  livemode: boolean | null;
  webhookSource: WebhookSource | null;
  taxHandling: TaxHandling | null;
  priceTaxBehavior: PriceTaxBehavior | null;
}

// One configuration in the admin list (ADR-016): never the secrets.
export interface ProviderConfigurationView {
  id: string;
  key: string;
  status: ProviderConfigurationStatus;
  webhookPath: string;
  webhookUrl: string | null;
  provider: BillingProviderName;
  mode: ProviderMode;
  externalAccountId: string;
  accountName: string | null;
  livemode: boolean;
  webhookSource: WebhookSource;
  taxHandling: TaxHandling;
  priceTaxBehavior: PriceTaxBehavior | null;
  usage: ProviderConfigurationUsage;
  createdAt: Date;
  deactivatedAt: Date | null;
  retiredAt: Date | null;
}

export interface RetiredProviderConfiguration extends ProviderConfigurationView {
  // The provider refused the erased key's last call: the endpoint Pilo created is left at
  // the provider, for the admin to delete there.
  webhookEndpointLeft: boolean;
}

// Lower-case header names, as Node.js gives them.
export type WebhookHeaders = Record<string, string | string[] | undefined>;

// A configuration found by the key a provider's call presents, with the application it belongs to.
export interface PresentedProviderConfiguration {
  configuration: ProviderConfiguration;
  applicationId: string;
}

// Runs work for an application: its queries, and the jobs it queues, then belong to it.
export type InApplication = <T>(applicationId: string, work: () => Promise<T>) => Promise<T>;

export interface ReceiveWebhookInput {
  provider: string;
  configurationKey: string;
  rawBody: Buffer;
  headers: WebhookHeaders;
}

export interface ProcessWebhookEventJob {
  webhookEventId: string;
}

export interface CreateCheckoutInput {
  sessionToken: string;
  organizationId: string;
  // A catalog price, or a checkout link's token (ADR-017 § 4): one of the two.
  priceId?: string;
  checkoutLink?: string;
  // The link's quantity when left out, else 1.
  quantity?: number;
  // A code the buyer typed (ADR-017 § 1); it replaces a link's code.
  promotionCode?: string;
  // The subscription starts paid even when the price has a trial: the application grants
  // trials its own way (#481).
  skipTrial?: boolean;
}

export interface CheckoutInput {
  sessionToken: string;
  organizationId: string;
  checkoutId: string;
}

export interface PaymentGraceJob {
  organizationId: string;
  actionId: string;
}

export interface SubscriptionInput {
  sessionToken: string;
  organizationId: string;
  subscriptionId: string;
}

export interface SyncSubscriptionJob {
  providerConfigurationId: string;
  externalSubscriptionId: string;
}

export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];
export type AnalyticsBucket = (typeof ANALYTICS_INTERVALS)[number];

// What the analytics read: [from, to) and the previous period [previousFrom, from), in buckets.
// `end` is what the admin is shown as the period's end: `to`, or now when it is in the future.
export interface AnalyticsRange {
  from: Date;
  to: Date;
  previousFrom: Date;
  bucket: AnalyticsBucket;
  end: Date;
}

// What the admin asks the analytics for: a period up to now, or a range of UTC dates (YYYY-MM-DD,
// both included) with its interval; optionally only some catalog products (#543).
export interface AnalyticsRequest {
  period?: AnalyticsPeriod;
  from?: string;
  to?: string;
  interval?: AnalyticsBucket;
  productIds?: string[];
}

// An amount in its own currency (minor units): amounts are never converted.
export interface Money {
  currency: string;
  amount: number;
}

// The journal before a date, per kind and currency: what the analytics start from.
export interface RevenueTotal {
  kind: RevenueEntryKind;
  currency: string;
  count: number;
  mrrChange: number;
}

// The journal of a bucket (a UTC day or month), per kind and currency.
export interface RevenueBucketTotal extends RevenueTotal {
  bucket: Date;
  collected: number;
  // MRR moves up and down, apart: expansion and contraction.
  mrrUp: number;
  mrrDown: number;
}

// Checkouts started within a range, per status and currency.
export interface CheckoutTotal {
  // Started in the current period (else in the previous one).
  current: boolean;
  status: CheckoutStatus;
  currency: string;
  count: number;
  amount: number;
}

// The analytics reads take the catalog prices they are limited to (#543), null for every sale.
// An entry counts for its subscription's current price, or its purchase's checkout price: a plan
// changed from one product to another counts for the new one.
export type AnalyticsPrices = string[] | null;

export interface RevenueReader {
  revenueBefore(date: Date, prices?: AnalyticsPrices): Promise<RevenueTotal[]>;
  revenueBuckets(
    from: Date,
    to: Date,
    bucket: AnalyticsBucket,
    prices?: AnalyticsPrices,
  ): Promise<RevenueBucketTotal[]>;
  // Organizations with a paid subscription running now, per currency.
  payingOrganizations(prices?: AnalyticsPrices): Promise<{ currency: string; count: number }[]>;
  // MRR of the subscriptions set to end at their period end, not ended yet.
  mrrAtRisk(prices?: AnalyticsPrices): Promise<Money[]>;
  checkoutTotals(
    previousFrom: Date,
    from: Date,
    to: Date,
    prices?: AnalyticsPrices,
  ): Promise<CheckoutTotal[]>;
  // MRR now of these organizations, per currency (zero amounts left out).
  organizationMrr(organizationIds: string[]): Promise<OrganizationMrr[]>;
  // Collected since the start by an organization, per currency, with the payments counted.
  organizationRevenue(organizationId: string): Promise<OrganizationRevenue[]>;
  // The organizations with the most MRR now, or the most collected since the start, in one
  // currency, highest first (#532). Zero amounts are left out.
  rankOrganizations(criteria: OrganizationRankCriteria): Promise<OrganizationMrr[]>;
}

export interface OrganizationRankCriteria {
  by: OrganizationRanking;
  currency: string;
  limit: number;
}

export interface SubscriptionProvider {
  catalogSubscriptionId: string;
  provider: string;
}

// A subscription's discount as the admin sees it (ADR-017 § 3), with its MRR after it.
export interface SubscriptionDiscountView {
  catalogSubscriptionId: string;
  discountId: string;
  // The code typed at checkout, as the admin wrote it.
  promotionCode: string | null;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  endsAt: Date | null;
  // Whether it applies to the current period.
  active: boolean;
  // The subscription's MRR after the discount; null once ended or when its price is unknown.
  mrr: Money | null;
}

// A discounted subscription across organizations, with the code its checkout used.
export interface DiscountedSubscription {
  subscription: BillingSubscription;
  promotionCode: string | null;
}

// Paid and pending redemptions of a discount or a code (ADR-017 § 1).
export interface RedemptionCounts {
  redeemed: number;
  reserved: number;
}

export interface OrganizationRevenue extends Money {
  payments: number;
}

export interface OrganizationMrr extends Money {
  organizationId: string;
}

export interface Comparison<T> {
  current: T;
  previous: T;
}

export interface AnalyticsPoint {
  start: Date;
  // At the bucket's end.
  mrr: Money[];
  activeSubscriptions: number;
  // Within the bucket.
  revenue: Money[];
  newSubscriptions: number;
  churnedSubscriptions: number;
}

export interface Analytics {
  // null for a custom range (#543).
  period: AnalyticsPeriod | null;
  // The products it is limited to; empty: every sale.
  productIds: string[];
  from: Date;
  to: Date;
  previousFrom: Date;
  bucket: AnalyticsBucket;
  currencies: string[];
  // At the end of the period (current) and at its start (previous).
  mrr: Comparison<Money[]>;
  // Now: MRR without the subscriptions set to end at their period end.
  committedMrr: Money[];
  // Now: MRR per organization with a paid subscription, per currency.
  arpu: Money[];
  revenue: Comparison<Money[]>;
  mrrMovement: {
    new: Money[];
    expansion: Money[];
    contraction: Money[];
    churned: Money[];
    net: Money[];
  };
  activeSubscriptions: Comparison<number>;
  newSubscriptions: Comparison<number>;
  canceledSubscriptions: Comparison<number>;
  churnedSubscriptions: Comparison<number>;
  // Churned during the period ÷ active at its start; null without any active.
  churnRate: Comparison<number | null>;
  // Free trials (#240) started, converted by a first payment, and converted ÷ settled (converted
  // or ended unpaid) during the period; null without any settled.
  trialsStarted: Comparison<number>;
  trialConversions: Comparison<number>;
  trialConversionRate: Comparison<number | null>;
  checkoutsStarted: Comparison<number>;
  checkoutsPaid: Comparison<number>;
  checkoutConversion: Comparison<number | null>;
  // The frozen amounts of expired checkouts.
  notCollected: Comparison<Money[]>;
  series: AnalyticsPoint[];
}

// One import request as it goes (#437).
export interface ImportContext {
  configuration: ProviderConfiguration;
  provider: BillingProvider;
  now: Date;
  // The current mappings of the configuration, by provider price; kept up to date as the
  // request goes.
  linked: Map<string, PriceMapping>;
  products: Map<string, ProductImport>;
}

// What importing one price did, before the request names the price.
export type Imported = Omit<PriceImport, 'externalProductId' | 'externalPriceId'>;

export type OrganizationRanking = (typeof ORGANIZATION_RANKINGS)[number];
