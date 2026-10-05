import type { BillingSettings } from '../domain/billing-settings.js';
import type {
  BillingProviderName,
  ComparablePrice,
  ProviderMode,
  WebhookEventStatus,
} from '../domain/billing.types.js';
import type { PriceMapping } from '../domain/price-mapping.js';
import type { ProviderConfiguration } from '../domain/provider-configuration.js';
import type { WebhookEvent } from '../domain/webhook-event.js';

// Ports implemented by the infrastructure layer.

export interface ProviderConfigurationRepository {
  active(): Promise<ProviderConfiguration | null>;
  findById(id: string): Promise<ProviderConfiguration | null>;
  // Active or not: an inactive configuration still receives its customers' events.
  findByKey(key: string): Promise<ProviderConfiguration | null>;
  // Inserts the configuration as the active one; the previous one is deactivated, never deleted.
  activate(configuration: ProviderConfiguration, now: Date): Promise<'saved' | 'key_taken'>;
}

export interface BillingSettingsRepository {
  get(): Promise<BillingSettings>;
  save(settings: BillingSettings): Promise<void>;
}

export interface PriceMappingRepository {
  list(providerConfigurationId: string): Promise<PriceMapping[]>;
  // Replaces the mapping of this catalog price for this configuration.
  put(mapping: PriceMapping): Promise<void>;
  // false when there was none.
  delete(catalogPriceId: string, providerConfigurationId: string): Promise<boolean>;
}

export interface WebhookEventRepository {
  // 'duplicate' when this provider event was already received for this configuration.
  insert(event: WebhookEvent): Promise<'saved' | 'duplicate'>;
  findById(id: string): Promise<WebhookEvent | null>;
  save(event: WebhookEvent): Promise<void>;
  list(filter: { status?: WebhookEventStatus; limit: number }): Promise<WebhookEvent[]>;
}

// What the provider says about a webhook it signed.
export interface ProviderEvent {
  id: string;
  type: string;
  externalObjectId: string | null;
}

// A payment provider, as Platform uses it (ADR-009 § 9): the journeys Platform supports, never
// an imagined union of every provider. D1 needs these; checkouts, subscriptions, refunds and
// the portal come with D2 to D5.
export interface BillingProvider {
  // The account behind the API secret; throws ProviderCredentialsRejectedError.
  verifyCredentials(): Promise<{ externalAccountId: string }>;
  // null when the provider has no such price.
  retrievePrice(externalPriceId: string): Promise<ComparablePrice | null>;
  // Throws WebhookSignatureError when the signature does not match. Each provider reads its own
  // signature header.
  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): ProviderEvent;
}

// The adapters Platform ships, by provider name; built for one account's secrets.
export interface BillingProvidersRegistry {
  supports(provider: string): provider is BillingProviderName;
  create(
    provider: BillingProviderName,
    secrets: { apiSecret: string; webhookSecret: string },
  ): BillingProvider;
}

// The catalog domain.
export interface CatalogPrices {
  // null when the price does not exist.
  find(priceId: string): Promise<ComparablePrice | null>;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface ConfigureProviderInput {
  key: string;
  provider: string;
  apiSecret: string;
  webhookSecret: string;
}

export interface ProviderView {
  configured: boolean;
  id: string | null;
  key: string | null;
  // To register at the provider, on the instance's own host.
  webhookPath: string | null;
  provider: BillingProviderName | null;
  mode: ProviderMode | null;
  externalAccountId: string | null;
}

// Lower-case header names, as Node.js gives them.
export type WebhookHeaders = Record<string, string | string[] | undefined>;

export interface ReceiveWebhookInput {
  provider: string;
  configurationKey: string;
  rawBody: Buffer;
  headers: WebhookHeaders;
}

export interface ProcessWebhookEventJob {
  webhookEventId: string;
}
