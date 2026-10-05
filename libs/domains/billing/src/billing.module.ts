import { Module } from '@nestjs/common';
import { SECRET_CIPHER, type SecretCipher } from '@pilo-platform/encryption';
import { JOB_QUEUE, type JobQueue } from '@pilo-platform/jobs';
import {
  BILLING_CATALOG_PRICES,
  BILLING_PROVIDERS_REGISTRY,
  BILLING_SETTINGS_REPOSITORY,
  PRICE_MAPPING_REPOSITORY,
  PROVIDER_CONFIGURATION_REPOSITORY,
  WEBHOOK_EVENT_REPOSITORY,
} from './application/billing.constants.js';
import type {
  BillingProvidersRegistry,
  BillingSettingsRepository,
  CatalogPrices,
  PriceMappingRepository,
  ProviderConfigurationRepository,
  WebhookEventRepository,
} from './application/billing.types.js';
import { ConfigureBillingProvider } from './application/configure-billing-provider.js';
import { DeletePriceMapping } from './application/delete-price-mapping.js';
import { GetBillingProvider } from './application/get-billing-provider.js';
import { GetBillingSettings } from './application/get-billing-settings.js';
import { ListPriceMappings } from './application/list-price-mappings.js';
import { ListWebhookEvents } from './application/list-webhook-events.js';
import { ProviderAccess } from './application/provider-access.js';
import { PutPriceMapping } from './application/put-price-mapping.js';
import { ReceiveWebhook } from './application/receive-webhook.js';
import { UpdateBillingSettings } from './application/update-billing-settings.js';
import { billingInfrastructureProviders } from './billing.providers.js';
import { BillingAdminController } from './presentation/http/billing-admin.controller.js';
import { BillingWebhooksController } from './presentation/http/billing-webhooks.controller.js';

// Billing is a capability of each instance (ADR-009). Use cases stay framework-free: they are
// wired here with factories. BILLING_CATALOG_PRICES (catalog) is provided by apps/api bridges.
@Module({
  controllers: [BillingAdminController, BillingWebhooksController],
  providers: [
    ...billingInfrastructureProviders(),
    {
      provide: ConfigureBillingProvider,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
      ) => new ConfigureBillingProvider(configurations, registry, cipher),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY, BILLING_PROVIDERS_REGISTRY, SECRET_CIPHER],
    },
    {
      provide: GetBillingProvider,
      useFactory: (configurations: ProviderConfigurationRepository) =>
        new GetBillingProvider(configurations),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY],
    },
    {
      provide: GetBillingSettings,
      useFactory: (settings: BillingSettingsRepository) => new GetBillingSettings(settings),
      inject: [BILLING_SETTINGS_REPOSITORY],
    },
    {
      provide: UpdateBillingSettings,
      useFactory: (settings: BillingSettingsRepository) => new UpdateBillingSettings(settings),
      inject: [BILLING_SETTINGS_REPOSITORY],
    },
    {
      provide: PutPriceMapping,
      useFactory: (
        access: ProviderAccess,
        mappings: PriceMappingRepository,
        catalogPrices: CatalogPrices,
      ) => new PutPriceMapping(access, mappings, catalogPrices),
      inject: [ProviderAccess, PRICE_MAPPING_REPOSITORY, BILLING_CATALOG_PRICES],
    },
    {
      provide: DeletePriceMapping,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        mappings: PriceMappingRepository,
      ) => new DeletePriceMapping(configurations, mappings),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY, PRICE_MAPPING_REPOSITORY],
    },
    {
      provide: ListPriceMappings,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        mappings: PriceMappingRepository,
      ) => new ListPriceMappings(configurations, mappings),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY, PRICE_MAPPING_REPOSITORY],
    },
    {
      provide: ListWebhookEvents,
      useFactory: (events: WebhookEventRepository) => new ListWebhookEvents(events),
      inject: [WEBHOOK_EVENT_REPOSITORY],
    },
    {
      provide: ReceiveWebhook,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        events: WebhookEventRepository,
        queue: JobQueue,
      ) => new ReceiveWebhook({ configurations, registry, cipher, events, queue }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        WEBHOOK_EVENT_REPOSITORY,
        JOB_QUEUE,
      ],
    },
  ],
})
export class BillingModule {}
