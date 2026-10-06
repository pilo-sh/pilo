import { Inject, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { SECRET_CIPHER, type SecretCipher } from '@pilo-platform/encryption';
import { JOB_QUEUE, JOB_RUNNER, type JobQueue, type JobRunner } from '@pilo-platform/jobs';
import {
  BILLING_CATALOG_FULFILMENT,
  BILLING_PROVIDERS_REGISTRY,
  BILLING_SETTINGS_REPOSITORY,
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
import { billingInfrastructureProviders } from './billing.providers.js';

// Worker side: processes the webhook inbox by Platform event kind, subscription syncs and
// expired payment graces. BILLING_CATALOG_FULFILMENT (catalog) is provided by apps/worker
// bridges.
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
      ) => new SyncCheckout({ configurations, registry, cipher, store, catalog, lifecycle }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        SALES_STORE,
        BILLING_CATALOG_FULFILMENT,
        SubscriptionLifecycle,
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
      ) => new SyncSubscription({ configurations, registry, cipher, store, lifecycle, mappings }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        SALES_STORE,
        SubscriptionLifecycle,
        PRICE_MAPPING_REPOSITORY,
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
      ) => new ExpirePaymentGrace({ configurations, registry, cipher, store, lifecycle }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        SALES_STORE,
        SubscriptionLifecycle,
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
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runner.work(PROCESS_WEBHOOK_EVENT_JOB, (job) => this.processEvent.execute(job));
    await this.runner.work(SYNC_SUBSCRIPTION_JOB, (job) => this.syncSubscription.execute(job));
    await this.runner.work(PAYMENT_GRACE_JOB, (job) => this.expireGrace.execute(job));
  }
}
