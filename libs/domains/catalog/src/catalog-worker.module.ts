import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { CommerceEngine } from './application/commerce-engine.js';
import { COMMERCE_STORE } from './application/catalog.constants.js';
import type { CommerceStore } from './application/catalog.types.js';
import { RecordBillingPurchase } from './application/record-billing-purchase.js';
import { PostgresCommerceStore } from './infrastructure/postgres-commerce.store.js';

// What the worker needs from the catalog: recording the purchases billing confirmed paid.
// Global, so that the apps/worker bridges can use it.
@Global()
@Module({
  providers: [
    {
      provide: COMMERCE_STORE,
      useFactory: (db: Database) => new PostgresCommerceStore(db),
      inject: [DATABASE],
    },
    { provide: CommerceEngine, useFactory: () => new CommerceEngine() },
    {
      provide: RecordBillingPurchase,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new RecordBillingPurchase(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
  ],
  exports: [RecordBillingPurchase],
})
export class CatalogWorkerModule {}
