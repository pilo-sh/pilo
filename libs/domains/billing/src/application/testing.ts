import type { SecretCipher } from '@pilo-platform/encryption';
import type { JobDefinition, JobQueue } from '@pilo-platform/jobs';
import { BillingSettings } from '../domain/billing-settings.js';
import type {
  BillingProviderName,
  BillingSettingsState,
  ComparablePrice,
  PriceMappingState,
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

  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): ProviderEvent {
    if (headers['x-fake-signature'] !== `signed:${this.secrets.webhookSecret}`) {
      throw new WebhookSignatureError();
    }
    const body = JSON.parse(rawBody.toString()) as { id: string; type: string; objectId?: string };
    return { id: body.id, type: body.type, externalObjectId: body.objectId ?? null };
  }
}

export class FakeProviderWorld implements BillingProvidersRegistry {
  // API secret → account id.
  readonly accounts = new Map<string, string>();
  readonly prices = new Map<string, ComparablePrice>();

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
