import { Global, Module } from '@nestjs/common';
import { BILLING_CATALOG_FULFILMENT } from '@pilo-platform/billing';
import {
  AdvanceBillingSubscription,
  ChangeBillingSubscription,
  EndBillingSubscription,
  RecordBillingPurchase,
  StartBillingSubscription,
} from '@pilo-platform/catalog';
import { CatalogBillingFulfilment } from './catalog-billing-fulfilment.js';

// Cross-domain ports of the worker's domains (docs/ARCHITECTURE.md → Dependency rules), like the
// API's bridges: domains never import each other.
@Global()
@Module({
  providers: [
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
  ],
  exports: [BILLING_CATALOG_FULFILMENT],
})
export class WorkerBridgesModule {}
