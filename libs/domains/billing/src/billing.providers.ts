import type { Provider } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { SECRET_CIPHER, type SecretCipher } from '@pilo-platform/encryption';
import {
  BILLING_ADAPTER_ENDPOINTS,
  BILLING_PROVIDERS_REGISTRY,
  BILLING_SETTINGS_REPOSITORY,
  PRICE_MAPPING_REPOSITORY,
  PROVIDER_CONFIGURATION_REPOSITORY,
  SALES_STORE,
  WEBHOOK_EVENT_REPOSITORY,
} from './application/billing.constants.js';
import type {
  BillingProvidersRegistry,
  ProviderConfigurationRepository,
} from './application/billing.types.js';
import { ProviderAccess } from './application/provider-access.js';
import { AdapterBillingProviders } from './infrastructure/adapter/adapter-billing-providers.js';
import type { AdapterEndpoint } from './infrastructure/billing.types.js';
import { PostgresBillingSettingsRepository } from './infrastructure/postgres-billing-settings.repository.js';
import { PostgresPriceMappingRepository } from './infrastructure/postgres-price-mapping.repository.js';
import { PostgresProviderConfigurationRepository } from './infrastructure/postgres-provider-configuration.repository.js';
import { PostgresSalesStore } from './infrastructure/postgres-sales.store.js';
import { PostgresWebhookEventRepository } from './infrastructure/postgres-webhook-event.repository.js';

// Adapters shared by the API module and the worker module.
export function billingInfrastructureProviders(): Provider[] {
  return [
    {
      provide: PROVIDER_CONFIGURATION_REPOSITORY,
      useFactory: (db: Database) => new PostgresProviderConfigurationRepository(db),
      inject: [DATABASE],
    },
    {
      provide: BILLING_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresBillingSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PRICE_MAPPING_REPOSITORY,
      useFactory: (db: Database) => new PostgresPriceMappingRepository(db),
      inject: [DATABASE],
    },
    {
      provide: WEBHOOK_EVENT_REPOSITORY,
      useFactory: (db: Database) => new PostgresWebhookEventRepository(db),
      inject: [DATABASE],
    },
    {
      provide: SALES_STORE,
      useFactory: (db: Database) => new PostgresSalesStore(db),
      inject: [DATABASE],
    },
    {
      provide: BILLING_PROVIDERS_REGISTRY,
      useFactory: (endpoints: Record<string, AdapterEndpoint>) =>
        new AdapterBillingProviders(endpoints),
      inject: [BILLING_ADAPTER_ENDPOINTS],
    },
    {
      provide: ProviderAccess,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
      ) => new ProviderAccess(configurations, registry, cipher),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY, BILLING_PROVIDERS_REGISTRY, SECRET_CIPHER],
    },
  ];
}
