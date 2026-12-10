import { Inject, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import { JOB_QUEUE, JOB_RUNNER, type JobQueue, type JobRunner } from '@pilo/jobs';
import {
  BILLING_CATALOG_FULFILMENT,
  BILLING_CATALOG_PRICES,
  BILLING_CATALOG_PUBLICATIONS,
  PRODUCT_TAX_CODE_REPOSITORY,
  PROVIDER_PRODUCT_REPOSITORY,
  SYNC_PROVIDER_PRODUCT_JOB,
  BILLING_PROVIDERS_REGISTRY,
  BILLING_SETTINGS_REPOSITORY,
  DISCOUNT_REPOSITORY,
  PAYMENT_GRACE_JOB,
  PRICE_MAPPING_REPOSITORY,
  PROCESS_WEBHOOK_EVENT_JOB,
  SYNC_SUBSCRIPTION_JOB,
  PROVIDER_CONFIGURATION_REPOSITORY,
  SALES_STORE,
  WEBHOOK_EVENT_REPOSITORY,
} from './application/billing.constants.js';
import type {
  BillingProvidersRegistry,
  BillingSettingsRepository,
  CatalogFulfilment,
  CatalogPrices,
  CatalogPublications,
  ProductTaxCodeRepository,
  ProviderProductRepository,
  DiscountRepository,
  PriceMappingRepository,
  ProviderConfigurationRepository,
  SalesStore,
  WebhookEventRepository,
} from './application/billing.types.js';
import { ProcessWebhookEvent } from './application/process-webhook-event.js';
import { ExpirePaymentGrace } from './application/expire-payment-grace.js';
import { SubscriptionLifecycle } from './application/subscription-lifecycle.js';
import { SyncCheckout } from './application/sync-checkout.js';
import { SyncSubscription } from './application/sync-subscription.js';
import { SyncProviderProduct } from './application/sync-provider-product.js';
import { billingInfrastructureProviders } from './billing.providers.js';

// Worker side: processes the webhook inbox by Pilo event kind, subscription syncs, expired
// payment graces and the follow-ups of catalog changes at the provider (#437).
// BILLING_CATALOG_FULFILMENT, BILLING_CATALOG_PRICES and BILLING_CATALOG_PUBLICATIONS (catalog)
// are provided by apps/worker bridges.
@Module({
  providers: [
    ...billingInfrastructureProviders(),
    {
      provide: SubscriptionLifecycle,
      useFactory: (
        store: SalesStore,
        catalog: CatalogFulfilment,
        queue: JobQueue,
        settings: BillingSettingsRepository,
      ) => new SubscriptionLifecycle({ store, catalog, queue, settings }),
      inject: [SALES_STORE, BILLING_CATALOG_FULFILMENT, JOB_QUEUE, BILLING_SETTINGS_REPOSITORY],
    },
    {
      provide: SyncCheckout,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        store: SalesStore,
        catalog: CatalogFulfilment,
        lifecycle: SubscriptionLifecycle,
        prices: CatalogPrices,
        discounts: DiscountRepository,
      ) =>
        new SyncCheckout({
          configurations,
          registry,
          cipher,
          store,
          catalog,
          lifecycle,
          prices,
          discounts,
        }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        SALES_STORE,
        BILLING_CATALOG_FULFILMENT,
        SubscriptionLifecycle,
        BILLING_CATALOG_PRICES,
        DISCOUNT_REPOSITORY,
      ],
    },
    {
      provide: SyncSubscription,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        store: SalesStore,
        lifecycle: SubscriptionLifecycle,
        mappings: PriceMappingRepository,
        prices: CatalogPrices,
      ) =>
        new SyncSubscription({
          configurations,
          registry,
          cipher,
          store,
          lifecycle,
          mappings,
          prices,
        }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        SALES_STORE,
        SubscriptionLifecycle,
        PRICE_MAPPING_REPOSITORY,
        BILLING_CATALOG_PRICES,
      ],
    },
    {
      provide: ExpirePaymentGrace,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        store: SalesStore,
        lifecycle: SubscriptionLifecycle,
        prices: CatalogPrices,
      ) => new ExpirePaymentGrace({ configurations, registry, cipher, store, lifecycle, prices }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        SALES_STORE,
        SubscriptionLifecycle,
        BILLING_CATALOG_PRICES,
      ],
    },
    {
      provide: SyncProviderProduct,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        products: ProviderProductRepository,
        mappings: PriceMappingRepository,
        taxCodes: ProductTaxCodeRepository,
        catalog: CatalogPublications,
      ) =>
        new SyncProviderProduct({
          configurations,
          registry,
          cipher,
          products,
          mappings,
          taxCodes,
          catalog,
        }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        PROVIDER_PRODUCT_REPOSITORY,
        PRICE_MAPPING_REPOSITORY,
        PRODUCT_TAX_CODE_REPOSITORY,
        BILLING_CATALOG_PUBLICATIONS,
      ],
    },
    {
      provide: ProcessWebhookEvent,
      useFactory: (
        events: WebhookEventRepository,
        checkouts: SyncCheckout,
        subscriptions: SyncSubscription,
      ) =>
        new ProcessWebhookEvent(events, {
          CHECKOUT_UPDATED: (event) => checkouts.execute(event),
          CHECKOUT_PAYMENT_FAILED: (event) => checkouts.execute(event),
          SUBSCRIPTION_UPDATED: (event) => subscriptions.fromEvent(event),
        }),
      inject: [WEBHOOK_EVENT_REPOSITORY, SyncCheckout, SyncSubscription],
    },
  ],
})
export class BillingWorkerModule implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_RUNNER) private readonly runner: JobRunner,
    @Inject(ProcessWebhookEvent) private readonly processEvent: ProcessWebhookEvent,
    @Inject(SyncSubscription) private readonly syncSubscription: SyncSubscription,
    @Inject(ExpirePaymentGrace) private readonly expireGrace: ExpirePaymentGrace,
    @Inject(SyncProviderProduct) private readonly syncProduct: SyncProviderProduct,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runner.work(PROCESS_WEBHOOK_EVENT_JOB, (job) => this.processEvent.execute(job));
    await this.runner.work(SYNC_SUBSCRIPTION_JOB, (job) => this.syncSubscription.execute(job));
    await this.runner.work(PAYMENT_GRACE_JOB, (job) => this.expireGrace.execute(job));
    await this.runner.work(SYNC_PROVIDER_PRODUCT_JOB, (job) => this.syncProduct.execute(job));
  }
}
