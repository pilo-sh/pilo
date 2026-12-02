import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { CommerceEngine } from './application/commerce-engine.js';
import { COMMERCE_STORE, PRICE_REPOSITORY } from './application/catalog.constants.js';
import type { CommerceStore, PriceRepository } from './application/catalog.types.js';
import { FindPrice } from './application/find-price.js';
import { AdvanceBillingSubscription } from './application/advance-billing-subscription.js';
import { ChangeBillingSubscription } from './application/change-billing-subscription.js';
import { EndBillingSubscription } from './application/end-billing-subscription.js';
import { RecordBillingPurchase } from './application/record-billing-purchase.js';
import { StartBillingSubscription } from './application/start-billing-subscription.js';
import { CATALOG_EVENT_WRITER } from './infrastructure/catalog.constants.js';
import type { CatalogEventWriter } from './infrastructure/catalog.types.js';
import { PostgresCommerceStore } from './infrastructure/postgres-commerce.store.js';
import { PostgresPriceRepository } from './infrastructure/postgres-price.repository.js';

// What the worker needs from the catalog: recording the purchases and subscriptions billing
// confirmed paid, moving billing-managed subscriptions, and the prices billing's revenue journal
// measures.
// Global, so that the apps/worker bridges can use it.
@Global()
@Module({
  providers: [
    {
      provide: COMMERCE_STORE,
      useFactory: (db: Database, events: CatalogEventWriter) =>
        new PostgresCommerceStore(db, events),
      inject: [DATABASE, CATALOG_EVENT_WRITER],
    },
    {
      provide: PRICE_REPOSITORY,
      useFactory: (db: Database) => new PostgresPriceRepository(db),
      inject: [DATABASE],
    },
    {
      provide: FindPrice,
      useFactory: (prices: PriceRepository) => new FindPrice(prices),
      inject: [PRICE_REPOSITORY],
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
    FindPrice,
    RecordBillingPurchase,
    StartBillingSubscription,
    AdvanceBillingSubscription,
    ChangeBillingSubscription,
    EndBillingSubscription,
  ],
})
export class CatalogWorkerModule {}
