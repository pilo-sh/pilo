import { Global, Module } from '@nestjs/common';
import { BILLING_CATALOG_PURCHASES } from '@pilo-platform/billing';
import { RecordBillingPurchase } from '@pilo-platform/catalog';
import { CatalogBillingPurchases } from './catalog-billing-purchases.js';

// Cross-domain ports of the worker's domains (docs/ARCHITECTURE.md → Dependency rules), like the
// API's bridges: domains never import each other.
@Global()
@Module({
  providers: [
    {
      provide: BILLING_CATALOG_PURCHASES,
      useFactory: (recordPurchase: RecordBillingPurchase) =>
        new CatalogBillingPurchases(recordPurchase),
      inject: [RecordBillingPurchase],
    },
  ],
  exports: [BILLING_CATALOG_PURCHASES],
})
export class WorkerBridgesModule {}
