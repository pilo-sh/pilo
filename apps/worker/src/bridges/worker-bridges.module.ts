import { Global, Module } from '@nestjs/common';
import { CATALOG_EVENT_WRITER } from '@pilo/catalog';
import { PostgresOrganizationActivityRecorder } from '@pilo/organizations';
import { PostgresWebhookOutbox } from '@pilo/webhooks';
import {
  BILLING_CATALOG_FULFILMENT,
  BILLING_CATALOG_PRICES,
  BILLING_EVENT_WRITER,
} from '@pilo/billing';
import {
  AdvanceBillingSubscription,
  ChangeBillingSubscription,
  EndBillingSubscription,
  FindPrice,
  RecordBillingPurchase,
  StartBillingSubscription,
} from '@pilo/catalog';
import { CatalogBillingFulfilment } from './catalog-billing-fulfilment.js';
import { CatalogBillingPrices } from './catalog-billing-prices.js';
import { WebhooksDomainEvents } from './webhooks-domain-events.js';

// Cross-domain ports of the worker's domains (docs/ARCHITECTURE.md → Dependency rules), like the
// API's bridges: domains never import each other.
@Global()
@Module({
  providers: [
    {
      provide: WebhooksDomainEvents,
      useFactory: () =>
        new WebhooksDomainEvents(
          new PostgresWebhookOutbox(),
          new PostgresOrganizationActivityRecorder(),
        ),
    },
    { provide: CATALOG_EVENT_WRITER, useExisting: WebhooksDomainEvents },
    { provide: BILLING_EVENT_WRITER, useExisting: WebhooksDomainEvents },
    {
      provide: BILLING_CATALOG_FULFILMENT,
      useFactory: (
        recordPurchase: RecordBillingPurchase,
        start: StartBillingSubscription,
        advance: AdvanceBillingSubscription,
        end: EndBillingSubscription,
        change: ChangeBillingSubscription,
      ) => new CatalogBillingFulfilment(recordPurchase, start, advance, end, change),
      inject: [
        RecordBillingPurchase,
        StartBillingSubscription,
        AdvanceBillingSubscription,
        EndBillingSubscription,
        ChangeBillingSubscription,
      ],
    },
    {
      provide: BILLING_CATALOG_PRICES,
      useFactory: (findPrice: FindPrice) => new CatalogBillingPrices(findPrice),
      inject: [FindPrice],
    },
  ],
  exports: [
    CATALOG_EVENT_WRITER,
    BILLING_EVENT_WRITER,
    BILLING_CATALOG_FULFILMENT,
    BILLING_CATALOG_PRICES,
  ],
})
export class WorkerBridgesModule {}
