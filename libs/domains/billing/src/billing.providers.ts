import { BILLING_EVENT_WRITER } from './infrastructure/billing.constants.js';
import type { BillingEventWriter } from './infrastructure/billing.types.js';
import type { Provider } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import {
  BILLING_PROVIDERS_REGISTRY,
  BILLING_SETTINGS_REPOSITORY,
  CHECKOUT_LINK_REPOSITORY,
  DISCOUNT_REPOSITORY,
  PRICE_MAPPING_REPOSITORY,
  PRODUCT_TAX_CODE_REPOSITORY,
  IMPORTED_PRODUCT_REPOSITORY,
  PROVIDER_PRODUCT_REPOSITORY,
  PROVIDER_CONFIGURATION_REPOSITORY,
  SALES_STORE,
  WEBHOOK_EVENT_REPOSITORY,
} from './application/billing.constants.js';
import type {
  BillingProvidersRegistry,
  ProviderConfigurationRepository,
} from './application/billing.types.js';
import { ProviderAccess } from './application/provider-access.js';
import { InProcessBillingProviders } from './infrastructure/billing-providers.js';
import { PostgresBillingSettingsRepository } from './infrastructure/postgres-billing-settings.repository.js';
import { PostgresCheckoutLinkRepository } from './infrastructure/postgres-checkout-link.repository.js';
import { PostgresDiscountRepository } from './infrastructure/postgres-discount.repository.js';
import { PostgresImportedProductRepository } from './infrastructure/postgres-imported-product.repository.js';
import { PostgresPriceMappingRepository } from './infrastructure/postgres-price-mapping.repository.js';
import { PostgresProductTaxCodeRepository } from './infrastructure/postgres-product-tax-code.repository.js';
import { PostgresProviderProductRepository } from './infrastructure/postgres-provider-product.repository.js';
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
      provide: PROVIDER_PRODUCT_REPOSITORY,
      useFactory: (db: Database) => new PostgresProviderProductRepository(db),
      inject: [DATABASE],
    },
    {
      provide: IMPORTED_PRODUCT_REPOSITORY,
      useFactory: (db: Database) => new PostgresImportedProductRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PRODUCT_TAX_CODE_REPOSITORY,
      useFactory: (db: Database) => new PostgresProductTaxCodeRepository(db),
      inject: [DATABASE],
    },
    {
      provide: DISCOUNT_REPOSITORY,
      useFactory: (db: Database) => new PostgresDiscountRepository(db),
      inject: [DATABASE],
    },
    {
      provide: CHECKOUT_LINK_REPOSITORY,
      useFactory: (db: Database) => new PostgresCheckoutLinkRepository(db),
      inject: [DATABASE],
    },
    {
      provide: WEBHOOK_EVENT_REPOSITORY,
      useFactory: (db: Database) => new PostgresWebhookEventRepository(db),
      inject: [DATABASE],
    },
    {
      provide: SALES_STORE,
      useFactory: (db: Database, events: BillingEventWriter) => new PostgresSalesStore(db, events),
      inject: [DATABASE, BILLING_EVENT_WRITER],
    },
    {
      provide: BILLING_PROVIDERS_REGISTRY,
      useFactory: () => new InProcessBillingProviders(),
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
