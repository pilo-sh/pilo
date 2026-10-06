import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { CommerceEngine } from './application/commerce-engine.js';
import { COMMERCE_STORE } from './application/catalog.constants.js';
import type { CommerceStore } from './application/catalog.types.js';
import { AdvanceBillingSubscription } from './application/advance-billing-subscription.js';
import { ChangeBillingSubscription } from './application/change-billing-subscription.js';
import { EndBillingSubscription } from './application/end-billing-subscription.js';
import { RecordBillingPurchase } from './application/record-billing-purchase.js';
import { StartBillingSubscription } from './application/start-billing-subscription.js';
import { PostgresCommerceStore } from './infrastructure/postgres-commerce.store.js';

// What the worker needs from the catalog: recording the purchases and subscriptions billing
// confirmed paid, and moving billing-managed subscriptions.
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
    {
      provide: StartBillingSubscription,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new StartBillingSubscription(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: AdvanceBillingSubscription,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new AdvanceBillingSubscription(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: ChangeBillingSubscription,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new ChangeBillingSubscription(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: EndBillingSubscription,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new EndBillingSubscription(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
  ],
  exports: [
    RecordBillingPurchase,
    StartBillingSubscription,
    AdvanceBillingSubscription,
    ChangeBillingSubscription,
    EndBillingSubscription,
  ],
})
export class CatalogWorkerModule {}
