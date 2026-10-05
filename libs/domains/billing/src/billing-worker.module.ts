import { Inject, Module, type OnApplicationBootstrap } from '@nestjs/common';
import { SECRET_CIPHER, type SecretCipher } from '@pilo-platform/encryption';
import { JOB_RUNNER, type JobRunner } from '@pilo-platform/jobs';
import {
  BILLING_CATALOG_PURCHASES,
  BILLING_PROVIDERS_REGISTRY,
  PROCESS_WEBHOOK_EVENT_JOB,
  PROVIDER_CONFIGURATION_REPOSITORY,
  SALES_STORE,
  WEBHOOK_EVENT_REPOSITORY,
} from './application/billing.constants.js';
import type {
  BillingProvidersRegistry,
  CatalogPurchases,
  ProviderConfigurationRepository,
  SalesStore,
  WebhookEventRepository,
} from './application/billing.types.js';
import { ProcessWebhookEvent } from './application/process-webhook-event.js';
import { SyncCheckout } from './application/sync-checkout.js';
import { billingInfrastructureProviders } from './billing.providers.js';

// Worker side: processes the webhook inbox, by Platform event kind. BILLING_CATALOG_PURCHASES
// (catalog) is provided by apps/worker bridges.
@Module({
  providers: [
    ...billingInfrastructureProviders(),
    {
      provide: SyncCheckout,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        store: SalesStore,
        catalog: CatalogPurchases,
      ) => new SyncCheckout({ configurations, registry, cipher, store, catalog }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        SALES_STORE,
        BILLING_CATALOG_PURCHASES,
      ],
    },
    {
      provide: ProcessWebhookEvent,
      useFactory: (events: WebhookEventRepository, sync: SyncCheckout) =>
        new ProcessWebhookEvent(events, {
          CHECKOUT_UPDATED: (event) => sync.execute(event),
          CHECKOUT_PAYMENT_FAILED: (event) => sync.execute(event),
        }),
      inject: [WEBHOOK_EVENT_REPOSITORY, SyncCheckout],
    },
  ],
})
export class BillingWorkerModule implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_RUNNER) private readonly runner: JobRunner,
    @Inject(ProcessWebhookEvent) private readonly processEvent: ProcessWebhookEvent,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runner.work(PROCESS_WEBHOOK_EVENT_JOB, (job) => this.processEvent.execute(job));
  }
}
