import type { SecretCipher } from '@pilo-platform/encryption';
import type { JobDefinition, JobQueue } from '@pilo-platform/jobs';
import { BillingPurchase } from '../domain/billing-purchase.js';
import { BillingSettings } from '../domain/billing-settings.js';
import { Checkout } from '../domain/checkout.js';
import type {
  BillingProviderName,
  BillingSettingsState,
  BillingCustomerState,
  BillingPurchaseState,
  CheckoutState,
  ComparablePrice,
  PriceMappingState,
  ProviderCheckout,
  WebhookEventKind,
  ProviderConfigurationState,
  WebhookEventState,
  WebhookEventStatus,
} from '../domain/billing.types.js';
import { ProviderCredentialsRejectedError, WebhookSignatureError } from '../domain/errors.js';
import { PriceMapping } from '../domain/price-mapping.js';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { WebhookEvent } from '../domain/webhook-event.js';
import type {
  BillingProvider,
  BillingProvidersRegistry,
  BillingSettingsRepository,
  CatalogPrices,
  CatalogPurchases,
  CatalogSale,
  CatalogSales,
  OrganizationDirectory,
  OrganizationSales,
  Person,
  PersonResolver,
  SalesStore,
  PriceMappingRepository,
  ProviderConfigurationRepository,
  ProviderEvent,
  WebhookHeaders,
  WebhookEventRepository,
} from './billing.types.js';

// In-memory adapters for unit tests.

export class InMemoryProviderConfigurations implements ProviderConfigurationRepository {
  readonly rows: ProviderConfigurationState[] = [];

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

  async put(mapping: PriceMapping) {
    const state = mapping.toState();
    const index = this.rows.findIndex(
      (row) =>
        row.catalogPriceId === state.catalogPriceId &&
        row.providerConfigurationId === state.providerConfigurationId,
    );
    if (index === -1) {
      this.rows.push(state);
    } else {
      this.rows[index] = state;
    }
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
    return { externalAccountId: accountId };
  }

  async retrievePrice(externalPriceId: string) {
    return this.world.prices.get(externalPriceId) ?? null;
  }

  async createCustomer(input: { organizationId: string; email: string | null }) {
    this.world.customers.push(input);
    return { externalCustomerId: `cus_${this.world.customers.length}` };
  }

  async createCheckout(input: {
    externalCustomerId: string;
    externalPriceId: string;
    quantity: number;
    reference: string;
    successUrl: string;
    cancelUrl: string;
  }) {
    const price = this.world.prices.get(input.externalPriceId);
    const id = `cs_${this.world.sessions.size + 1}`;
    this.world.sessions.set(id, {
      externalSessionId: id,
      reference: input.reference,
      sessionStatus: 'open',
      paymentStatus: 'unpaid',
      externalPaymentId: null,
      amountTotal: (price?.amount ?? 0) * input.quantity,
      currency: price?.currency.toLowerCase() ?? null,
    });
    this.world.successUrls.push(input.successUrl);
    return { externalSessionId: id, url: `https://pay.example.test/${id}` };
  }

  async retrieveCheckout(externalSessionId: string) {
    return { ...this.world.sessions.get(externalSessionId)! };
  }

  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): ProviderEvent {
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
  readonly prices = new Map<string, ComparablePrice>();
  readonly customers: { organizationId: string; email: string | null }[] = [];
  readonly sessions = new Map<string, ProviderCheckout>();
  readonly successUrls: string[] = [];

  // The customer pays: the session completes with a payment.
  pay(sessionId: string) {
    const session = this.sessions.get(sessionId)!;
    session.sessionStatus = 'complete';
    session.paymentStatus = 'paid';
    session.externalPaymentId = `pi_${sessionId}`;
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

  async enqueue<TData extends object>(definition: JobDefinition<TData>, data: TData) {
    this.jobs.push({ name: definition.name, data });
    return `job_${this.jobs.length}`;
  }
}

export class InMemorySales implements SalesStore {
  readonly customers: BillingCustomerState[] = [];
  readonly checkouts = new Map<string, CheckoutState>();
  readonly purchases = new Map<string, BillingPurchaseState>();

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
    });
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

// The catalog's side of a sale: what it would sell, and the purchases recorded by reference.
export class FakeCatalogSales implements CatalogSales, CatalogPurchases {
  readonly sales = new Map<string, CatalogSale>();
  readonly recorded = new Map<string, { revisionId: string; priceId: string; quantity: number }>();

  async prepare(_organizationId: string, priceId: string) {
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
