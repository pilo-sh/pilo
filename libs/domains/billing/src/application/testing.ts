import { inMemoryPage, instantKey, type PageRequest } from '@pilo/pagination';
import { IN_MEMORY_APPLICATION_ID } from './billing.constants.js';
import type { SecretCipher } from '@pilo/encryption';
import type { EnqueueOptions, JobDefinition, JobQueue } from '@pilo/jobs';
import { BillingPurchase } from '../domain/billing-purchase.js';
import { BillingSettings } from '../domain/billing-settings.js';
import { BillingSubscription } from '../domain/billing-subscription.js';
import { Checkout } from '../domain/checkout.js';
import { CheckoutLink } from '../domain/checkout-link.js';
import type { CheckoutLinkState } from '../domain/billing.types.js';
import type {
  BillingProviderName,
  BillingSettingsState,
  BillingCustomerState,
  BillingPurchaseState,
  BillingSubscriptionState,
  CheckoutMode,
  CheckoutState,
  ComparablePrice,
  RevenueEntryState,
  PriceMappingState,
  ProviderCheckout,
  Cancellation,
  ProviderSubscription,
  ScheduledActionState,
  WebhookEventKind,
  ProviderConfigurationState,
  WebhookEventState,
  WebhookEventStatus,
  CatalogPlan,
  ImportedProductState,
  ProductTaxCodeState,
  ProviderCatalogProduct,
  ProviderPrice,
  ProviderPriceTaxBehavior,
  ProviderProductState,
  ProviderTaxCode,
  ProviderTaxStatus,
  RetiredPriceMappingState,
} from '../domain/billing.types.js';
import {
  PriceNotRepresentableError,
  ProductTaxCodeInvalidError,
  ProviderObjectConflictError,
  ProviderUnavailableError,
  ProviderCredentialsInsufficientError,
  ProviderCredentialsRejectedError,
  WebhookSignatureError,
  WebhookUrlRejectedError,
} from '../domain/errors.js';
import { PriceMapping } from '../domain/price-mapping.js';
import { Discount } from '../domain/discount.js';
import { PromotionCode } from '../domain/promotion-code.js';
import type {
  DiscountState,
  PromotionCodeState,
  RedemptionState,
} from '../domain/billing.types.js';
import type {
  CatalogDrafts,
  CatalogProducts,
  CouponMappingState,
  ImportedProductRepository,
  ProviderCatalogEntry,
  ProviderCatalogPage,
  DiscountRepository,
  RedemptionCounts,
} from './billing.types.js';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { ScheduledAction } from '../domain/scheduled-action.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import type {
  CatalogOffer,
  CatalogOffers,
  CheckoutLinkRepository,
  BillingProvider,
  BillingProvidersRegistry,
  CheckoutSalesCriteria,
  CheckoutSalesScope,
  CustomerDirectory,
  CustomerLabel,
  BillingSettingsRepository,
  CatalogPrices,
  CatalogFulfilment,
  CatalogSale,
  CatalogSales,
  OrganizationDirectory,
  OrganizationSales,
  Person,
  PersonResolver,
  SalesStore,
  PriceMappingRepository,
  ProviderConfigurationRepository,
  ProviderConfigurationUsage,
  ProviderEvent,
  WebhookHeaders,
  WebhookEventRepository,
  CatalogChange,
  CatalogPublications,
  ProductTaxCodeRepository,
  ProviderCheckoutRequest,
  ProviderProductRepository,
  ProviderProductUpdate,
  ProviderPublication,
  PublishableProduct,
} from './billing.types.js';

// In-memory adapters for unit tests.

export class InMemoryProviderConfigurations implements ProviderConfigurationRepository {
  readonly rows: ProviderConfigurationState[] = [];
  // The application of a configuration, by id; the default one when not set.
  readonly applications = new Map<string, string>();

  async active() {
    const state = this.rows.find((row) => row.active);
    return state ? ProviderConfiguration.restore(state) : null;
  }

  async findById(id: string) {
    const state = this.rows.find((row) => row.id === id);
    return state ? ProviderConfiguration.restore(state) : null;
  }

  async findByKey(key: string) {
    const state = this.rows.find((row) => row.key === key);
    return state ? ProviderConfiguration.restore(state) : null;
  }

  async findPresented(key: string) {
    return this.rows
      .filter((row) => row.key === key)
      .map((row) => ({
        configuration: ProviderConfiguration.restore(row),
        applicationId: this.applications.get(row.id) ?? IN_MEMORY_APPLICATION_ID,
      }));
  }

  async activate(configuration: ProviderConfiguration, now: Date) {
    if (this.rows.some((row) => row.key === configuration.key)) {
      return 'key_taken' as const;
    }
    for (const row of this.rows.filter((candidate) => candidate.active)) {
      row.active = false;
      row.deactivatedAt = now;
    }
    this.rows.push(configuration.toState());
    return 'saved' as const;
  }

  async list() {
    return this.rows
      .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((row) => ProviderConfiguration.restore(row));
  }

  async save(configuration: ProviderConfiguration) {
    const index = this.rows.findIndex((row) => row.id === configuration.id);
    this.rows[index] = configuration.toState();
  }

  // Set by tests: the relations each configuration still holds.
  readonly usages = new Map<string, ProviderConfigurationUsage>();

  async usage(id: string) {
    return this.usages.get(id) ?? { subscriptions: 0, checkouts: 0 };
  }
}

export class InMemoryBillingSettings implements BillingSettingsRepository {
  state: BillingSettingsState | null = null;

  async get() {
    return this.state ? BillingSettings.restore(this.state) : BillingSettings.initial();
  }

  async save(settings: BillingSettings) {
    this.state = settings.toState();
  }
}

export class InMemoryPriceMappings implements PriceMappingRepository {
  readonly rows: PriceMappingState[] = [];
  // The provider prices later mappings replaced.
  readonly retired: RetiredPriceMappingState[] = [];

  async list(providerConfigurationId: string) {
    return this.rows
      .filter((row) => row.providerConfigurationId === providerConfigurationId)
      .map((row) => PriceMapping.restore(row));
  }

  async find(catalogPriceId: string, providerConfigurationId: string) {
    const state = this.rows.find(
      (row) =>
        row.catalogPriceId === catalogPriceId &&
        row.providerConfigurationId === providerConfigurationId,
    );
    return state ? PriceMapping.restore(state) : null;
  }

  async findByExternal(providerConfigurationId: string, externalPriceId: string) {
    const same = (row: { providerConfigurationId: string; externalPriceId: string }) =>
      row.providerConfigurationId === providerConfigurationId &&
      row.externalPriceId === externalPriceId;
    const retired: PriceMappingState[] = this.retired.filter(same).map((row) => ({
      catalogPriceId: row.catalogPriceId,
      providerConfigurationId: row.providerConfigurationId,
      externalPriceId: row.externalPriceId,
      origin: row.origin,
      taxBehavior: null,
      createdAt: row.retiredAt,
    }));
    return [...this.rows.filter(same), ...retired].map((row) => PriceMapping.restore(row));
  }

  async saveTaxBehavior(
    catalogPriceId: string,
    providerConfigurationId: string,
    taxBehavior: ProviderPriceTaxBehavior,
  ) {
    const row = this.rows.find(
      (candidate) =>
        candidate.catalogPriceId === catalogPriceId &&
        candidate.providerConfigurationId === providerConfigurationId,
    );
    if (row) {
      row.taxBehavior = taxBehavior;
    }
  }

  async put(mapping: PriceMapping) {
    const state = mapping.toState();
    const index = this.rows.findIndex(
      (row) =>
        row.catalogPriceId === state.catalogPriceId &&
        row.providerConfigurationId === state.providerConfigurationId,
    );
    if (index === -1) {
      this.rows.push(state);
      return;
    }
    const replaced = this.rows[index]!;
    if (replaced.externalPriceId !== state.externalPriceId) {
      this.retired.push({
        catalogPriceId: replaced.catalogPriceId,
        providerConfigurationId: replaced.providerConfigurationId,
        externalPriceId: replaced.externalPriceId,
        origin: replaced.origin,
        retiredAt: state.createdAt,
      });
    }
    this.rows[index] = state;
  }

  async delete(catalogPriceId: string, providerConfigurationId: string) {
    const index = this.rows.findIndex(
      (row) =>
        row.catalogPriceId === catalogPriceId &&
        row.providerConfigurationId === providerConfigurationId,
    );
    if (index === -1) {
      return false;
    }
    this.rows.splice(index, 1);
    return true;
  }
}

export class InMemoryWebhookEvents implements WebhookEventRepository {
  readonly rows: WebhookEventState[] = [];

  async insert(event: WebhookEvent) {
    const state = event.toState();
    if (
      this.rows.some(
        (row) =>
          row.providerConfigurationId === state.providerConfigurationId &&
          row.externalEventId === state.externalEventId,
      )
    ) {
      return 'duplicate' as const;
    }
    this.rows.push(state);
    return 'saved' as const;
  }

  async findById(id: string) {
    const state = this.rows.find((row) => row.id === id);
    return state ? WebhookEvent.restore(state) : null;
  }

  async findByExternalId(providerConfigurationId: string, externalEventId: string) {
    const state = this.rows.find(
      (row) =>
        row.providerConfigurationId === providerConfigurationId &&
        row.externalEventId === externalEventId,
    );
    return state ? WebhookEvent.restore(state) : null;
  }

  async save(event: WebhookEvent) {
    const state = event.toState();
    this.rows.splice(
      this.rows.findIndex((row) => row.id === state.id),
      1,
      state,
    );
  }

  async list(filter: { status?: WebhookEventStatus; limit: number }) {
    return this.rows
      .filter((row) => filter.status === undefined || row.status === filter.status)
      .toReversed()
      .slice(0, filter.limit)
      .map((row) => WebhookEvent.restore(row));
  }
}

// A provider whose account, prices and webhook signatures the test controls. A webhook body is
// `{ id, type, objectId }`, its `x-fake-signature` header `signed:<webhookSecret>`.
// What the provider charges with a coupon: its own rounding of a percentage.
function discounted(subtotal: number, coupon: DiscountState | undefined): number {
  if (!coupon) {
    return subtotal;
  }
  return coupon.percentOff === null
    ? Math.max(0, subtotal - coupon.amountOff)
    : subtotal - Math.round((subtotal * coupon.percentOff) / 100);
}

export class FakeProvider implements BillingProvider {
  constructor(
    private readonly world: FakeProviderWorld,
    private readonly secrets: { apiSecret: string; webhookSecret: string },
  ) {}

  async verifyCredentials() {
    const accountId = this.world.accounts.get(this.secrets.apiSecret);
    if (!accountId) {
      throw new ProviderCredentialsRejectedError();
    }
    const missing = this.world.missingPermissions.get(this.secrets.apiSecret);
    if (missing) {
      throw new ProviderCredentialsInsufficientError(missing);
    }
    return { externalAccountId: accountId, accountName: `Account ${accountId}`, livemode: false };
  }

  async createWebhookEndpoint(url: string, key: string) {
    if (this.world.rejectedWebhookUrls.some((prefix) => url.startsWith(prefix))) {
      throw new WebhookUrlRejectedError();
    }
    const id = `we_${this.world.webhookEndpoints.length + 1}`;
    this.world.webhookEndpoints.push({ id, url, key, deleted: false });
    return { externalEndpointId: id, secret: `whsec_${id}` };
  }

  async deleteWebhookEndpoint(externalEndpointId: string) {
    // A key removed from the world was revoked at the provider.
    if (!this.world.accounts.has(this.secrets.apiSecret)) {
      throw new ProviderCredentialsRejectedError();
    }
    const endpoint = this.world.webhookEndpoints.find(({ id }) => id === externalEndpointId);
    if (endpoint) {
      endpoint.deleted = true;
    }
  }

  async retrievePrice(externalPriceId: string): Promise<ProviderPrice | null> {
    this.world.priceReads.push(externalPriceId);
    const price = this.world.prices.get(externalPriceId);
    if (price) {
      return { taxBehavior: 'unspecified', ...price };
    }
    // A price the account already held, read like the real adapter reads any price: what is
    // not an amount per month or year is flattened, and never matches a catalog price.
    const held = this.world.catalog
      .flatMap((product) => product.prices)
      .find((candidate) => candidate.externalPriceId === externalPriceId);
    return held
      ? {
          type: held.type,
          amount: held.amount ?? 0,
          currency: held.currency,
          interval: held.interval === 'month' || held.interval === 'year' ? held.interval : null,
          intervalCount: held.intervalCount,
          active: held.active,
          taxBehavior: held.taxBehavior,
        }
      : null;
  }

  async listCatalog(page: { limit: number; after: string | null }): Promise<ProviderCatalogPage> {
    this.world.catalogPages.push(page);
    this.assertPermission('products');
    if (this.world.unavailable) {
      throw new ProviderUnavailableError('api_connection_error');
    }
    const start =
      page.after === null
        ? 0
        : this.world.catalog.findIndex((product) => product.externalProductId === page.after) + 1;
    const products = this.world.catalog.slice(start, start + page.limit);
    return {
      products: structuredClone(products),
      next:
        start + page.limit < this.world.catalog.length
          ? (products.at(-1)?.externalProductId ?? null)
          : null,
    };
  }

  async retrieveCatalogPrice(externalPriceId: string): Promise<ProviderCatalogEntry | null> {
    this.world.catalogPriceReads.push(externalPriceId);
    this.assertPermission('products');
    if (this.world.unavailable) {
      throw new ProviderUnavailableError('api_connection_error');
    }
    for (const { prices, ...product } of this.world.catalog) {
      const price = prices.find((candidate) => candidate.externalPriceId === externalPriceId);
      if (price) {
        return structuredClone({ product, price });
      }
    }
    return null;
  }

  async taxStatus(): Promise<ProviderTaxStatus> {
    this.assertPermission('tax_settings');
    if (this.world.unavailable) {
      throw new ProviderUnavailableError('api_connection_error');
    }
    return this.world.taxStatus;
  }

  taxCodes(): ProviderTaxCode[] {
    return this.world.taxCodes;
  }

  taxCodeSupport(taxCode: string) {
    return {
      valid: taxCode.startsWith('txcd_'),
      merchantOfRecordEligible: this.world.taxCodes.some(
        (known) => known.code === taxCode && known.merchantOfRecordEligible,
      ),
    };
  }

  // Like the real adapter: the product under an id derived from the catalog's, the price found
  // again among the prices Pilo created for it.
  async ensureProductAndPrice(publication: ProviderPublication) {
    this.world.publications.push(publication);
    this.assertPermission('products');
    if (this.world.unavailable) {
      throw new ProviderUnavailableError('api_connection_error');
    }
    const { price } = publication;
    if (price.interval === 'year' && price.intervalCount > 3) {
      throw new PriceNotRepresentableError('intervalCount');
    }
    if (publication.taxCode !== null && this.world.unknownTaxCodes.includes(publication.taxCode)) {
      throw new ProductTaxCodeInvalidError(publication.taxCode);
    }
    const externalProductId = `prod_${publication.catalogProductId}`;
    const existing = this.world.products.get(externalProductId);
    if (existing && existing.catalogProductId !== publication.catalogProductId) {
      throw new ProviderObjectConflictError('product');
    }
    if (!existing) {
      this.world.productCreations += 1;
    }
    this.world.products.set(externalProductId, {
      catalogProductId: publication.catalogProductId,
      name: publication.name,
      description: publication.description,
      taxCode: publication.taxCode,
      active: true,
    });
    // The product exists, the price does not yet: what a crash between the two leaves.
    this.assertPermission('prices');
    if (this.world.failPriceCreations > 0) {
      this.world.failPriceCreations -= 1;
      throw new ProviderUnavailableError('api_connection_error');
    }
    const found = [...this.world.createdPrices].find(
      ([id, created]) =>
        created.catalogPriceId === publication.catalogPriceId &&
        (this.world.prices.get(id)?.taxBehavior ?? 'unspecified') === publication.taxBehavior,
    );
    if (found) {
      this.world.prices.get(found[0])!.active = true;
      return { externalProductId, externalPriceId: found[0] };
    }
    this.world.priceCreations += 1;
    const externalPriceId = `price_pilo_${this.world.priceCreations}`;
    this.world.createdPrices.set(externalPriceId, {
      catalogPriceId: publication.catalogPriceId,
      externalProductId,
    });
    this.world.prices.set(externalPriceId, {
      ...price,
      ...this.world.createdPriceOverride,
      taxBehavior: publication.taxBehavior,
    });
    return { externalProductId, externalPriceId };
  }

  async updateProduct(update: ProviderProductUpdate) {
    this.assertPermission('products');
    const product = this.world.products.get(update.externalProductId);
    if (!product || product.catalogProductId !== update.catalogProductId) {
      return;
    }
    this.world.productUpdates.push(update);
    Object.assign(product, { active: update.active, ...update.details });
  }

  async setPriceActive(input: {
    externalPriceId: string;
    catalogPriceId: string;
    active: boolean;
  }) {
    this.assertPermission('prices');
    const created = this.world.createdPrices.get(input.externalPriceId);
    const price = this.world.prices.get(input.externalPriceId);
    if (!price || created?.catalogPriceId !== input.catalogPriceId) {
      return;
    }
    this.world.priceActivations.push(input);
    price.active = input.active;
  }

  private assertPermission(permission: string) {
    if (this.world.missingPermissions.get(this.secrets.apiSecret)?.includes(permission)) {
      throw new ProviderCredentialsInsufficientError([permission]);
    }
  }

  async createCustomer(input: { organizationId: string; email: string | null }) {
    this.world.customers.push(input);
    return { externalCustomerId: `cus_${this.world.customers.length}` };
  }

  async ensureCoupon(discount: DiscountState) {
    const id = `co_${discount.id}`;
    this.world.couponRequests.push(id);
    this.world.coupons.set(id, discount);
    return { externalCouponId: id };
  }

  async createCheckout(input: ProviderCheckoutRequest) {
    const price = this.world.prices.get(input.externalPriceId);
    const id = `cs_${this.world.sessions.size + 1}`;
    this.world.checkoutRequests.push(input);
    // A free trial charges nothing at the checkout.
    const charged = input.trialDays
      ? 0
      : discounted(
          (price?.amount ?? 0) * input.quantity,
          input.externalCouponId ? this.world.coupons.get(input.externalCouponId) : undefined,
        );
    // With a tax handling, the provider computes tax at the world's rate: on top of a
    // tax-exclusive price, inside a tax-inclusive one.
    const rate = input.tax === 'none' ? 0 : this.world.taxRate;
    const inclusive = price?.taxBehavior === 'inclusive';
    const amountTax = inclusive
      ? charged - Math.round(charged / (1 + rate))
      : Math.round(charged * rate);
    this.world.sessions.set(id, {
      externalSessionId: id,
      reference: input.reference,
      status: 'OPEN',
      paymentStatus: 'UNPAID',
      externalPaymentId: null,
      externalSubscriptionId: null,
      amountTotal: inclusive ? charged : charged + amountTax,
      amountTax,
      currency: price?.currency.toLowerCase() ?? null,
    });
    this.world.modes.set(id, input.mode);
    if (input.trialDays) {
      this.world.trials.set(id, input.trialDays);
    }
    this.world.sessionPlans.set(id, {
      externalPriceId: input.externalPriceId,
      quantity: input.quantity,
    });
    this.world.successUrls.push(input.successUrl);
    return { externalSessionId: id, url: `https://pay.example.test/${id}` };
  }

  async retrieveCheckout(externalSessionId: string) {
    return { ...this.world.sessions.get(externalSessionId)! };
  }

  async retrieveSubscription(externalSubscriptionId: string) {
    return { ...this.world.subscriptions.get(externalSubscriptionId)! };
  }

  async createPortalSession(input: {
    externalCustomerId: string;
    returnUrl: string;
    cancellation: 'END_OF_PERIOD' | 'IMMEDIATE';
  }) {
    this.world.portalSessions.push(input);
    return { url: `https://portal.example.test/${input.externalCustomerId}` };
  }

  async changeSubscription(
    externalSubscriptionId: string,
    change: { externalPriceId: string; quantity: number; timing: 'IMMEDIATE' | 'NEXT_PERIOD' },
  ) {
    this.world.changes.push({ externalSubscriptionId, ...change });
    const plan = { externalPriceId: change.externalPriceId, quantity: change.quantity };
    if (change.timing === 'NEXT_PERIOD') {
      this.world.scheduled.set(externalSubscriptionId, plan);
      return;
    }
    this.world.scheduled.delete(externalSubscriptionId);
    // The prorated invoice must be paid for the change to apply (pending_if_incomplete).
    if (!this.world.declineProrations) {
      Object.assign(this.world.subscriptions.get(externalSubscriptionId)!, plan);
    }
  }

  async cancelSubscription(
    externalSubscriptionId: string,
    timing: { atPeriodEnd: boolean },
    cancellation: Cancellation | null = null,
  ) {
    this.world.cancellations.push({
      externalSubscriptionId,
      ...timing,
      ...(cancellation && { cancellation }),
    });
    const subscription = this.world.subscriptions.get(externalSubscriptionId)!;
    if (timing.atPeriodEnd) {
      subscription.cancelAtPeriodEnd = true;
    } else {
      subscription.status = 'ended';
    }
    return { ...subscription };
  }

  async resumeSubscription(externalSubscriptionId: string) {
    this.world.resumptions.push(externalSubscriptionId);
    const subscription = this.world.subscriptions.get(externalSubscriptionId)!;
    subscription.cancelAtPeriodEnd = false;
    return { ...subscription };
  }

  async verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): Promise<ProviderEvent> {
    if (headers['x-fake-signature'] !== `signed:${this.secrets.webhookSecret}`) {
      throw new WebhookSignatureError();
    }
    const body = JSON.parse(rawBody.toString()) as {
      id: string;
      type: string;
      kind?: WebhookEventKind;
      objectId?: string;
    };
    return {
      id: body.id,
      type: body.type,
      kind: body.kind ?? null,
      externalObjectId: body.objectId ?? null,
    };
  }
}

export class FakeProviderWorld implements BillingProvidersRegistry {
  // API secret → account id.
  readonly accounts = new Map<string, string>();
  // API secret → permissions the key lacks.
  readonly missingPermissions = new Map<string, string[]>();
  readonly webhookEndpoints: { id: string; url: string; key: string; deleted: boolean }[] = [];
  // URL prefixes the provider will not send webhooks to.
  readonly rejectedWebhookUrls: string[] = [];
  readonly prices = new Map<string, ComparablePrice & { taxBehavior?: ProviderPriceTaxBehavior }>();
  // Every price read at the provider, in order.
  readonly priceReads: string[] = [];
  // What the account already sold before Pilo (#437): its own products and prices, in the
  // provider's order. A price of `prices` under the same id is what `retrievePrice` answers
  // instead (a price that changed since it was described).
  readonly catalog: ProviderCatalogProduct[] = [];
  readonly catalogPages: { limit: number; after: string | null }[] = [];
  readonly catalogPriceReads: string[] = [];
  // The products Pilo published, by provider id, and the prices it created for them.
  readonly products = new Map<
    string,
    {
      catalogProductId: string;
      name: string;
      description: string | null;
      taxCode: string | null;
      active: boolean;
    }
  >();
  readonly createdPrices = new Map<string, { catalogPriceId: string; externalProductId: string }>();
  readonly publications: ProviderPublication[] = [];
  readonly productUpdates: ProviderProductUpdate[] = [];
  readonly priceActivations: {
    externalPriceId: string;
    catalogPriceId: string;
    active: boolean;
  }[] = [];
  productCreations = 0;
  priceCreations = 0;
  // The next price creations fail after their product was created.
  failPriceCreations = 0;
  // What the provider answers instead of the price asked for (a provider that says otherwise).
  createdPriceOverride: Partial<ComparablePrice> = {};
  // The provider cannot be reached.
  unavailable = false;
  taxStatus: ProviderTaxStatus = { state: 'READY', missing: [] };
  // The share of a sale the provider computes as tax when a tax handling asks for it.
  taxRate = 0.2;
  taxCodes: ProviderTaxCode[] = [
    { code: 'txcd_10103001', name: 'SaaS - business use', merchantOfRecordEligible: true },
    { code: 'txcd_10000000', name: 'General - electronic', merchantOfRecordEligible: true },
  ];
  // Codes the provider refuses when a product carries them.
  readonly unknownTaxCodes: string[] = [];
  readonly checkoutRequests: ProviderCheckoutRequest[] = [];
  readonly customers: { organizationId: string; email: string | null }[] = [];
  readonly sessions = new Map<string, ProviderCheckout>();
  // Coupons the adapter created, by id.
  readonly coupons = new Map<string, DiscountState>();
  readonly couponRequests: string[] = [];
  readonly successUrls: string[] = [];
  readonly modes = new Map<string, CheckoutMode>();
  // sessionId → the days of free trial its subscription starts with.
  readonly trials = new Map<string, number>();
  readonly subscriptions = new Map<string, ProviderSubscription>();
  readonly cancellations: {
    externalSubscriptionId: string;
    atPeriodEnd: boolean;
    cancellation?: Cancellation;
  }[] = [];
  readonly resumptions: string[] = [];
  readonly portalSessions: {
    externalCustomerId: string;
    returnUrl: string;
    cancellation: string;
  }[] = [];
  readonly sessionPlans = new Map<string, { externalPriceId: string; quantity: number }>();
  readonly changes: {
    externalSubscriptionId: string;
    externalPriceId: string;
    quantity: number;
    timing: string;
  }[] = [];
  // Changes planned for the renewal, by subscription.
  readonly scheduled = new Map<string, { externalPriceId: string; quantity: number }>();
  // Prorated invoices of IMMEDIATE changes are not paid: nothing changes.
  declineProrations = false;

  // The customer pays: the session completes with a payment, or with a subscription whose first
  // period is paid (or is the free trial the session started).
  pay(sessionId: string, period?: { start: Date; end: Date }) {
    const session = this.sessions.get(sessionId)!;
    session.status = 'COMPLETE';
    // A subscription a discount made free starts without a payment.
    session.paymentStatus = session.amountTotal === 0 ? 'NO_PAYMENT_REQUIRED' : 'PAID';
    if (this.modes.get(sessionId) === 'subscription') {
      const id = `sub_${sessionId}`;
      session.externalSubscriptionId = id;
      this.subscriptions.set(id, {
        externalSubscriptionId: id,
        status: 'active',
        currentPeriodStart: period!.start,
        currentPeriodEnd: period!.end,
        cancelAtPeriodEnd: false,
        currentPeriodPaid: true,
        // The first period is paid through the checkout.
        latestInvoice: null,
        trialEndsAt: this.trials.has(sessionId) ? period!.end : null,
        ...this.sessionPlans.get(sessionId)!,
      });
    } else {
      session.externalPaymentId = `pi_${sessionId}`;
    }
  }

  // The provider renews: the next period is paid, on the plan scheduled for it if any, with an
  // invoice of `amountPaid` (minor units, EUR).
  renew(
    subscriptionId: string,
    period: { start: Date; end: Date },
    paid = true,
    amountPaid = 2900,
    taxAmount = 0,
  ) {
    Object.assign(this.subscriptions.get(subscriptionId)!, {
      status: 'active',
      trialEndsAt: null,
      currentPeriodStart: period.start,
      currentPeriodEnd: period.end,
      currentPeriodPaid: paid,
      latestInvoice: {
        externalInvoiceId: `in_${subscriptionId}_${period.start.getTime()}`,
        paid,
        amountPaid: paid ? amountPaid : 0,
        taxAmount: paid ? taxAmount : 0,
        currency: 'EUR',
      },
      ...this.scheduled.get(subscriptionId),
    });
    this.scheduled.delete(subscriptionId);
  }

  // A renewal payment failed; the provider retries.
  failRenewal(subscriptionId: string) {
    this.subscriptions.get(subscriptionId)!.status = 'past_due';
  }

  supports(provider: string): provider is BillingProviderName {
    return provider === 'stripe';
  }

  create(_provider: BillingProviderName, secrets: { apiSecret: string; webhookSecret: string }) {
    return new FakeProvider(this, secrets);
  }
}

export class InMemoryCatalogPrices implements CatalogPrices {
  readonly prices = new Map<string, ComparablePrice>();

  async find(priceId: string) {
    return this.prices.get(priceId) ?? null;
  }
}

// Reversible, visibly not plaintext.
export class FakeCipher implements SecretCipher {
  encrypt(plaintext: string) {
    return `enc(${plaintext})`;
  }

  decrypt(ciphertext: string) {
    return ciphertext.slice(4, -1);
  }
}

export class RecordingQueue implements JobQueue {
  readonly jobs: { name: string; data: object }[] = [];

  readonly options: (EnqueueOptions | undefined)[] = [];

  async enqueue<TData extends object>(
    definition: JobDefinition<TData>,
    data: TData,
    options?: EnqueueOptions,
  ) {
    this.jobs.push({ name: definition.name, data });
    this.options.push(options);
    return `job_${this.jobs.length}`;
  }
}

export class InMemorySales implements SalesStore {
  // Kept with the discounts, which count them; by checkout id.
  get redemptions(): Map<string, RedemptionState> {
    return this.discounts.redemptionRows;
  }

  // What the last page was asked with: a list read page by page never reads more.
  lastPageRequest: PageRequest | undefined;

  // The discounts its checkouts redeem.
  constructor(readonly discounts: InMemoryDiscounts = new InMemoryDiscounts()) {}

  readonly customers: BillingCustomerState[] = [];
  readonly checkouts = new Map<string, CheckoutState>();
  readonly purchases = new Map<string, BillingPurchaseState>();
  readonly subscriptions = new Map<string, BillingSubscriptionState>();
  readonly actions = new Map<string, ScheduledActionState>();
  // The revenue journal, by deduplication key.
  readonly revenue = new Map<string, RevenueEntryState>();

  // Paid: the place counts for good; failed or expired: the place is freed.
  private settleRedemption(checkout: CheckoutState) {
    const redemption = this.redemptions.get(checkout.id);
    if (!redemption) {
      return;
    }
    if (checkout.status === 'PAID') {
      redemption.status = 'REDEEMED';
    } else if (checkout.status !== 'PENDING') {
      this.redemptions.delete(checkout.id);
    }
  }

  forOrganization<T>(organizationId: string, work: (sales: OrganizationSales) => Promise<T>) {
    const ofOrganization = (state: { organizationId: string } | undefined) =>
      state?.organizationId === organizationId;
    return work({
      customer: async (configurationId) =>
        this.customers.find(
          (customer) =>
            customer.organizationId === organizationId &&
            customer.providerConfigurationId === configurationId,
        ) ?? null,
      insertCustomer: async (customer) => {
        const existing = this.customers.find(
          (candidate) =>
            candidate.organizationId === customer.organizationId &&
            candidate.providerConfigurationId === customer.providerConfigurationId,
        );
        if (existing) {
          return existing;
        }
        this.customers.push(customer);
        return customer;
      },
      insertCheckout: async (checkout) => {
        this.checkouts.set(checkout.id, checkout.toState());
      },
      saveCheckout: async (checkout) => {
        this.checkouts.set(checkout.id, checkout.toState());
        this.settleRedemption(checkout.toState());
      },
      lockPromotion: async (discountId, promotionCodeId) => {
        const discount = this.discounts.discounts.get(discountId);
        const code = this.discounts.promotionCodes.get(promotionCodeId);
        if (!discount || !code) {
          return null;
        }
        const redemptions = [...this.redemptions.values()];
        return {
          discount: structuredClone(discount),
          code: { ...code },
          usage: {
            discount: redemptions.filter((r) => r.discountId === discountId).length,
            code: redemptions.filter((r) => r.promotionCodeId === promotionCodeId).length,
          },
        };
      },
      insertRedemption: async (redemption) => {
        this.redemptions.set(redemption.checkoutId, { ...redemption });
      },
      findCheckout: async (id) => {
        const state = this.checkouts.get(id);
        return ofOrganization(state) ? Checkout.restore(state!) : null;
      },
      findCheckoutBySession: async (configurationId, sessionId) => {
        const state = [...this.checkouts.values()].find(
          (candidate) =>
            candidate.providerConfigurationId === configurationId &&
            candidate.externalSessionId === sessionId,
        );
        return ofOrganization(state) ? Checkout.restore(state!) : null;
      },
      purchaseOfCheckout: async (checkoutId) => {
        const state = [...this.purchases.values()].find(
          (purchase) => purchase.checkoutId === checkoutId,
        );
        return state ? BillingPurchase.restore(state) : null;
      },
      insertPurchase: async (purchase) => {
        const state = purchase.toState();
        if (
          [...this.purchases.values()].some((existing) => existing.checkoutId === state.checkoutId)
        ) {
          throw new Error('duplicate billing purchase');
        }
        this.purchases.set(state.id, state);
      },
      savePurchase: async (purchase) => {
        this.purchases.set(purchase.id, purchase.toState());
      },
      subscriptionOfCheckout: async (checkoutId) => {
        const state = [...this.subscriptions.values()].find(
          (subscription) => subscription.checkoutId === checkoutId,
        );
        return state ? BillingSubscription.restore(state) : null;
      },
      findSubscription: async (id) => {
        const state = this.subscriptions.get(id);
        return ofOrganization(state) ? BillingSubscription.restore(state!) : null;
      },
      findSubscriptionByExternal: async (configurationId, externalSubscriptionId) => {
        const state = [...this.subscriptions.values()].find(
          (candidate) =>
            candidate.providerConfigurationId === configurationId &&
            candidate.externalSubscriptionId === externalSubscriptionId,
        );
        return ofOrganization(state) ? BillingSubscription.restore(state!) : null;
      },
      listSubscriptions: async () =>
        [...this.subscriptions.values()]
          .filter(ofOrganization)
          .map((state) => BillingSubscription.restore(state)),
      subscriptionsPage: async (request) => {
        this.lastPageRequest = request;
        return inMemoryPage(
          [...this.subscriptions.values()]
            .filter(ofOrganization)
            .map((state) => BillingSubscription.restore(state)),
          request,
          {
            keyOf: (item) => [instantKey(item.toState().createdAt), item.id],
            idOf: (item) => item.id,
          },
        );
      },
      insertSubscription: async (subscription) => {
        const state = subscription.toState();
        if (
          [...this.subscriptions.values()].some(
            (existing) => existing.checkoutId === state.checkoutId,
          )
        ) {
          throw new Error('duplicate billing subscription');
        }
        this.subscriptions.set(state.id, state);
      },
      saveSubscription: async (subscription) => {
        this.subscriptions.set(subscription.id, subscription.toState());
      },
      insertAction: async (action) => {
        const state = action.toState();
        if (
          [...this.actions.values()].some(
            (existing) => existing.deduplicationKey === state.deduplicationKey,
          )
        ) {
          return false;
        }
        this.actions.set(state.id, state);
        return true;
      },
      findAction: async (id) => {
        const state = this.actions.get(id);
        return ofOrganization(state) ? ScheduledAction.restore(state!) : null;
      },
      pendingActions: async (billingSubscriptionId) =>
        [...this.actions.values()]
          .filter(
            (state) =>
              state.billingSubscriptionId === billingSubscriptionId && state.status === 'PENDING',
          )
          .map((state) => ScheduledAction.restore(state)),
      recordRevenue: async (entries) => {
        for (const entry of entries) {
          if (!this.revenue.has(entry.deduplicationKey)) {
            this.revenue.set(entry.deduplicationKey, { ...entry });
          }
        }
      },
      saveAction: async (action) => {
        this.actions.set(action.id, action.toState());
      },
    });
  }

  async organizationOfSubscription(configurationId: string, externalSubscriptionId: string) {
    return (
      [...this.subscriptions.values()].find(
        (subscription) =>
          subscription.providerConfigurationId === configurationId &&
          subscription.externalSubscriptionId === externalSubscriptionId,
      )?.organizationId ?? null
    );
  }

  async discountedSubscriptions(catalogSubscriptionIds: string[]) {
    return [...this.subscriptions.values()]
      .filter(
        (state) =>
          state.discount !== null &&
          state.catalogSubscriptionId !== null &&
          catalogSubscriptionIds.includes(state.catalogSubscriptionId),
      )
      .map((state) => ({
        subscription: BillingSubscription.restore(state),
        promotionCode: this.checkouts.get(state.checkoutId)?.promotionCode ?? null,
      }));
  }

  async pastDueSubscriptions() {
    return [...this.subscriptions.values()].flatMap((subscription) => {
      if (subscription.status !== 'PAST_DUE' || subscription.catalogSubscriptionId === null) {
        return [];
      }
      const grace = [...this.actions.values()]
        .filter(
          (action) =>
            action.billingSubscriptionId === subscription.id &&
            action.type === 'PAYMENT_GRACE_EXPIRED' &&
            action.status === 'PENDING',
        )
        .map((action) => action.executeAt.getTime());
      return [
        {
          organizationId: subscription.organizationId,
          catalogSubscriptionId: subscription.catalogSubscriptionId,
          graceEndsAt: grace.length ? new Date(Math.min(...grace)) : null,
        },
      ];
    });
  }

  async salesCheckouts(criteria: CheckoutSalesCriteria) {
    return [...this.checkouts.values()]
      .filter(
        (checkout) =>
          inCheckoutScope(checkout, criteria) &&
          (criteria.status === undefined || checkout.status === criteria.status) &&
          (criteria.before === undefined || checkout.id < criteria.before),
      )
      .toSorted((a, b) => (a.id < b.id ? 1 : -1))
      .slice(0, criteria.limit)
      .map((checkout) => Checkout.restore(checkout));
  }

  async salesCheckoutCounts(scope: CheckoutSalesScope) {
    const scoped = [...this.checkouts.values()].filter((checkout) =>
      inCheckoutScope(checkout, scope),
    );
    const count = (status: CheckoutState['status']) =>
      scoped.filter((checkout) => checkout.status === status).length;
    return {
      pending: count('PENDING'),
      paid: count('PAID'),
      failed: count('FAILED'),
      expired: count('EXPIRED'),
    };
  }

  async organizationOfSession(configurationId: string, sessionId: string) {
    return (
      [...this.checkouts.values()].find(
        (checkout) =>
          checkout.providerConfigurationId === configurationId &&
          checkout.externalSessionId === sessionId,
      )?.organizationId ?? null
    );
  }
}

// A price's period, which one product holds one active price of per market.
function cadence(price: { interval: string | null; intervalCount: number }): string {
  return `${price.interval}:${price.intervalCount}`;
}

function inCheckoutScope(checkout: CheckoutState, scope: CheckoutSalesScope): boolean {
  return (
    (scope.organizationIds === undefined ||
      scope.organizationIds.includes(checkout.organizationId)) &&
    (scope.from === undefined || checkout.createdAt >= scope.from) &&
    (scope.to === undefined || checkout.createdAt < scope.to)
  );
}

// Organizations by id: a search finds an id, an owner's email or part of a name.
export class FakeCustomerDirectory implements CustomerDirectory {
  constructor(readonly organizations: CustomerLabel[] = []) {}

  async search(query: string, limit: number) {
    const needle = query.toLowerCase();
    return this.organizations
      .filter(
        (organization) =>
          organization.id === query ||
          organization.ownerEmail === needle ||
          (organization.name ?? '').toLowerCase().includes(needle),
      )
      .slice(0, limit)
      .map((organization) => organization.id);
  }

  async labels(organizationIds: string[]) {
    return this.organizations.filter((organization) => organizationIds.includes(organization.id));
  }
}

// The catalog's side of a sale: what it would sell, the purchases recorded and the billing-managed
// subscriptions, by reference.
export class FakeCatalogSales implements CatalogSales, CatalogFulfilment {
  readonly sales = new Map<string, CatalogSale>();
  readonly recorded = new Map<string, { revisionId: string; priceId: string; quantity: number }>();
  readonly subscriptions = new Map<
    string,
    {
      priceId: string;
      quantity: number;
      periods: { start: Date; end: Date }[];
      // Plans applied after the start: now (with a differential) or at a renewal.
      changes: { at: 'NOW' | 'RENEWAL'; priceId: string; revisionId?: string; quantity: number }[];
      ended: boolean;
    }
  >();
  // priceId → what the catalog answers for a change to it.
  readonly changeAnswers = new Map<string, CatalogChange>();

  async startSubscription(input: {
    organizationId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference: string;
    periodStart: Date;
    periodEnd: Date;
    trialEndsAt: Date | null;
  }) {
    if (!this.subscriptions.has(input.reference)) {
      this.subscriptions.set(input.reference, {
        priceId: input.priceId,
        quantity: input.quantity,
        periods: [{ start: input.periodStart, end: input.periodEnd }],
        changes: [],
        ended: false,
      });
    }
    return { subscriptionId: `sub_${input.reference}` };
  }

  async advanceSubscription(input: {
    organizationId: string;
    reference: string;
    periodStart: Date;
    periodEnd: Date;
    plan?: CatalogPlan;
  }) {
    const subscription = this.subscriptions.get(input.reference)!;
    if (input.periodEnd > subscription.periods.at(-1)!.end) {
      subscription.periods.push({ start: input.periodStart, end: input.periodEnd });
      if (input.plan) {
        this.applyPlan(input.reference, 'RENEWAL', input.plan);
      }
    }
  }

  async changeSubscription(input: {
    organizationId: string;
    reference: string;
    plan: CatalogPlan;
  }) {
    this.applyPlan(input.reference, 'NOW', input.plan);
  }

  async prepareChange(input: {
    organizationId: string;
    reference: string;
    priceId: string;
    quantity?: number;
  }): Promise<CatalogChange> {
    const answer = this.changeAnswers.get(input.priceId);
    if (!answer) {
      return { allowed: false, reason: 'PRICE_NOT_FOUND' };
    }
    return answer.allowed ? { ...answer, quantity: input.quantity ?? answer.quantity } : answer;
  }

  private applyPlan(reference: string, at: 'NOW' | 'RENEWAL', plan: CatalogPlan) {
    const subscription = this.subscriptions.get(reference)!;
    if (subscription.priceId === plan.priceId && subscription.quantity === plan.quantity) {
      return;
    }
    subscription.priceId = plan.priceId;
    subscription.quantity = plan.quantity;
    subscription.changes.push({ at, ...plan });
  }

  async endSubscription(input: { organizationId: string; reference: string }) {
    this.subscriptions.get(input.reference)!.ended = true;
  }

  // Prices of private products: sold through a checkout link only.
  readonly privatePrices = new Set<string>();

  async prepare(_organizationId: string, priceId: string, viaLink: boolean) {
    if (this.privatePrices.has(priceId) && !viaLink) {
      return { sellable: false as const, reason: 'PRIVATE' };
    }
    return this.sales.get(priceId) ?? { sellable: false as const, reason: 'PRICE_NOT_FOUND' };
  }

  async record(input: {
    organizationId: string;
    revisionId: string;
    priceId: string;
    quantity: number;
    reference: string;
  }) {
    if (!this.recorded.has(input.reference)) {
      this.recorded.set(input.reference, input);
    }
    return { purchaseId: `pur_${input.reference}` };
  }
}

export class InMemoryPeople implements PersonResolver, OrganizationDirectory {
  readonly people = new Map<string, Person>();
  // `organization:account` → permissions.
  readonly memberships = new Map<string, string[]>();

  async resolve(sessionToken: string) {
    return this.people.get(sessionToken) ?? null;
  }

  async membership(organizationId: string, accountId: string) {
    return { permissions: this.memberships.get(`${organizationId}:${accountId}`) ?? null };
  }
}

export class InMemoryDiscounts implements DiscountRepository {
  readonly discounts = new Map<string, DiscountState>();
  readonly redemptionRows = new Map<string, RedemptionState>();

  async redemptions(discountIds: string[]) {
    const counts = new Map<string, RedemptionCounts>();
    for (const row of this.redemptionRows.values()) {
      if (!discountIds.includes(row.discountId)) {
        continue;
      }
      for (const id of [row.discountId, row.promotionCodeId]) {
        const total = counts.get(id) ?? { redeemed: 0, reserved: 0 };
        total[row.status === 'REDEEMED' ? 'redeemed' : 'reserved'] += 1;
        counts.set(id, total);
      }
    }
    return counts;
  }
  readonly promotionCodes = new Map<string, PromotionCodeState>();

  async list() {
    return [...this.discounts.values()]
      .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((state) => Discount.restore(state));
  }

  async find(id: string) {
    const state = this.discounts.get(id);
    return state ? Discount.restore(state) : null;
  }

  async insert(discount: Discount) {
    this.discounts.set(discount.id, discount.toState());
  }

  async save(discount: Discount) {
    this.discounts.set(discount.id, discount.toState());
  }

  async codes(discountIds: string[]) {
    return [...this.promotionCodes.values()]
      .filter((state) => discountIds.includes(state.discountId))
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((state) => PromotionCode.restore(state));
  }

  async findCode(id: string) {
    const state = this.promotionCodes.get(id);
    return state ? PromotionCode.restore(state) : null;
  }

  async insertCode(code: PromotionCode) {
    const state = code.toState();
    if ([...this.promotionCodes.values()].some((other) => other.codeKey === state.codeKey)) {
      return 'code_taken' as const;
    }
    this.promotionCodes.set(state.id, state);
    return 'saved' as const;
  }

  async saveCode(code: PromotionCode) {
    this.promotionCodes.set(code.id, code.toState());
  }

  async findCodeByText(code: string) {
    const key = PromotionCode.keyOf(code);
    const state = [...this.promotionCodes.values()].find((other) => other.codeKey === key);
    return state ? PromotionCode.restore(state) : null;
  }

  readonly coupons = new Map<string, CouponMappingState>();

  async coupon(discountId: string, providerConfigurationId: string) {
    return this.coupons.get(`${discountId}:${providerConfigurationId}`)?.externalCouponId ?? null;
  }

  async insertCoupon(mapping: CouponMappingState) {
    const key = `${mapping.discountId}:${mapping.providerConfigurationId}`;
    const existing = this.coupons.get(key);
    if (existing) {
      return existing.externalCouponId;
    }
    this.coupons.set(key, mapping);
    return mapping.externalCouponId;
  }
}

export class InMemoryCatalogProducts implements CatalogProducts {
  readonly ids = new Set<string>();
  // Price ids per product id.
  readonly prices = new Map<string, string[]>();

  async existing(productIds: string[]) {
    return productIds.filter((id) => this.ids.has(id));
  }

  async priceIds(productIds: string[]) {
    return productIds.flatMap((id) => this.prices.get(id) ?? []);
  }
}

export class InMemoryCheckoutLinks implements CheckoutLinkRepository {
  readonly rows = new Map<string, CheckoutLinkState>();

  async list() {
    return [...this.rows.values()]
      .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((state) => CheckoutLink.restore(state));
  }

  async find(id: string) {
    const state = this.rows.get(id);
    return state ? CheckoutLink.restore(state) : null;
  }

  async findByToken(token: string) {
    const state = [...this.rows.values()].find((row) => row.token === token);
    return state ? CheckoutLink.restore(state) : null;
  }

  async insert(link: CheckoutLink) {
    this.rows.set(link.id, link.toState());
  }

  async save(link: CheckoutLink) {
    this.rows.set(link.id, link.toState());
  }
}

export class InMemoryCatalogOffers implements CatalogOffers {
  readonly offers = new Map<string, CatalogOffer>();

  async describe(priceId: string) {
    return this.offers.get(priceId) ?? null;
  }
}

export class InMemoryProviderProducts implements ProviderProductRepository {
  readonly rows: ProviderProductState[] = [];

  async find(catalogProductId: string, providerConfigurationId: string) {
    return (
      this.rows.find(
        (row) =>
          row.catalogProductId === catalogProductId &&
          row.providerConfigurationId === providerConfigurationId,
      ) ?? null
    );
  }

  async list(providerConfigurationId?: string) {
    return this.rows.filter(
      (row) =>
        providerConfigurationId === undefined ||
        row.providerConfigurationId === providerConfigurationId,
    );
  }

  async listForProduct(catalogProductId: string) {
    return this.rows.filter((row) => row.catalogProductId === catalogProductId);
  }

  async put(product: ProviderProductState) {
    const index = this.rows.findIndex(
      (row) =>
        row.catalogProductId === product.catalogProductId &&
        row.providerConfigurationId === product.providerConfigurationId,
    );
    if (index === -1) {
      this.rows.push(product);
    } else {
      this.rows[index] = product;
    }
  }
}

export class InMemoryProductTaxCodes implements ProductTaxCodeRepository {
  readonly rows: ProductTaxCodeState[] = [];

  async list(provider: BillingProviderName) {
    return this.rows.filter((row) => row.provider === provider);
  }

  async find(provider: BillingProviderName, catalogProductId: string | null) {
    return (
      this.rows.find(
        (row) => row.provider === provider && row.catalogProductId === catalogProductId,
      ) ?? null
    );
  }

  async put(code: ProductTaxCodeState) {
    await this.delete(code.provider, code.catalogProductId);
    this.rows.push(code);
  }

  async delete(provider: BillingProviderName, catalogProductId: string | null) {
    const index = this.rows.findIndex(
      (row) => row.provider === provider && row.catalogProductId === catalogProductId,
    );
    if (index !== -1) {
      this.rows.splice(index, 1);
    }
  }
}

// The catalog as billing publishes it: products set by the tests.
export class InMemoryCatalogPublications implements CatalogPublications {
  readonly rows: PublishableProduct[] = [];

  async productOfPrice(priceId: string) {
    return (
      this.rows.find((product) => product.prices.some((price) => price.priceId === priceId)) ?? null
    );
  }

  async product(productId: string) {
    return this.rows.find((product) => product.productId === productId) ?? null;
  }

  async products() {
    return this.rows;
  }
}

export class InMemoryImportedProducts implements ImportedProductRepository {
  readonly rows: ImportedProductState[] = [];

  async find(providerConfigurationId: string, externalProductId: string) {
    return (
      this.rows.find(
        (row) =>
          row.providerConfigurationId === providerConfigurationId &&
          row.externalProductId === externalProductId,
      ) ?? null
    );
  }

  async list(providerConfigurationId: string) {
    return this.rows.filter((row) => row.providerConfigurationId === providerConfigurationId);
  }

  async claim(product: ImportedProductState) {
    const stored = await this.find(product.providerConfigurationId, product.externalProductId);
    if (stored) {
      return stored;
    }
    this.rows.push(product);
    return product;
  }

  async delete(providerConfigurationId: string, externalProductId: string) {
    const index = this.rows.findIndex(
      (row) =>
        row.providerConfigurationId === providerConfigurationId &&
        row.externalProductId === externalProductId,
    );
    if (index !== -1) {
      this.rows.splice(index, 1);
    }
  }
}

// The catalog as an import writes it, with the rules of the real one that an import meets: a
// key is unique, a product holds one active price per market and cadence, a period counts 12
// at most, a market must exist. What it creates is read back through the publications and the
// prices the other fakes answer with.
export class InMemoryCatalogDrafts implements CatalogDrafts {
  readonly keys = new Map<string, string>();
  readonly kinds = new Map<string, string>();
  readonly markets = new Set<string>();
  // priceId → market key (null: the default price).
  readonly priceMarkets = new Map<string, string | null>();
  readonly discarded: string[] = [];
  readonly withdrawn: string[] = [];
  private created = 0;

  constructor(
    private readonly publications: { rows: PublishableProduct[] },
    private readonly prices: { prices: Map<string, ComparablePrice> },
  ) {}

  priceRefusal(price: ComparablePrice) {
    if (!Number.isInteger(price.amount) || price.amount < 0 || price.amount > 100_000_000_00) {
      return 'amount' as const;
    }
    if (!/^[A-Z]{3}$/.test(price.currency)) {
      return 'currency' as const;
    }
    if (price.intervalCount < 1 || price.intervalCount > 12) {
      return 'intervalCount' as const;
    }
    return null;
  }

  async product(productId: string) {
    const key = this.keys.get(productId);
    return key === undefined ? null : { productId, key };
  }

  async createProduct(input: { key: string; name: string; kind: string }) {
    if (!['plan', 'add_on', 'service'].includes(input.kind) || !/^[\w.-]{1,50}$/.test(input.key)) {
      return { created: false as const, reason: 'INVALID' as const };
    }
    if ([...this.keys.values()].includes(input.key)) {
      return { created: false as const, reason: 'KEY_TAKEN' as const };
    }
    this.created += 1;
    const productId = `prd_imported_${this.created}`;
    this.keys.set(productId, input.key);
    this.kinds.set(productId, input.kind);
    this.publications.rows.push({
      productId,
      name: input.name,
      description: null,
      // Not offered until the admin activates it.
      active: false,
      prices: [],
    });
    return { created: true as const, productId, key: input.key };
  }

  async addPrice(input: { productId: string; marketKey: string | null; price: ComparablePrice }) {
    const product = this.publications.rows.find((row) => row.productId === input.productId);
    if (!product || !this.keys.has(input.productId)) {
      return { added: false as const, reason: 'PRODUCT_NOT_FOUND' as const };
    }
    if (input.marketKey !== null && !this.markets.has(input.marketKey)) {
      return { added: false as const, reason: 'MARKET_NOT_FOUND' as const };
    }
    if (
      product.prices.some(
        (price) =>
          price.active &&
          this.priceMarkets.get(price.priceId) === input.marketKey &&
          cadence(price) === cadence(input.price),
      )
    ) {
      return { added: false as const, reason: 'CADENCE_TAKEN' as const };
    }
    this.created += 1;
    const priceId = `prc_imported_${this.created}`;
    // The catalog creates a price active, whatever it is asked.
    const price = { ...input.price, active: true };
    product.prices.push({ priceId, ...price });
    this.prices.prices.set(priceId, price);
    this.priceMarkets.set(priceId, input.marketKey);
    return { added: true as const, priceId };
  }

  async discardProduct(productId: string) {
    this.discarded.push(productId);
    const index = this.publications.rows.findIndex((row) => row.productId === productId);
    if (index !== -1) {
      for (const price of this.publications.rows[index]!.prices) {
        this.prices.prices.delete(price.priceId);
      }
      this.publications.rows.splice(index, 1);
    }
    this.keys.delete(productId);
  }

  async withdrawPrice(priceId: string) {
    this.withdrawn.push(priceId);
    for (const product of this.publications.rows) {
      const price = product.prices.find((candidate) => candidate.priceId === priceId);
      if (price) {
        price.active = false;
      }
    }
    const held = this.prices.prices.get(priceId);
    if (held) {
      held.active = false;
    }
  }
}
