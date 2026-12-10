import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { DATABASE, type Database, forEachApplication } from '@pilo/database';
import { safeErrorMessage } from '@pilo/redaction';
import { CommerceEngine } from './application/commerce-engine.js';
import {
  CATALOG_SETTINGS_REPOSITORY,
  COMMERCE_STORE,
  PRICE_REPOSITORY,
  PRODUCT_REPOSITORY,
  PRODUCT_REVISION_REPOSITORY,
  PRODUCT_TRANSLATION_REPOSITORY,
  SUBSCRIPTION_SWEEP_INTERVAL_MS,
} from './application/catalog.constants.js';
import type {
  CatalogSettingsRepository,
  CommerceStore,
  PriceRepository,
  ProductRepository,
  ProductRevisionRepository,
  ProductTranslationRepository,
} from './application/catalog.types.js';
import { DescribePublication } from './application/describe-publication.js';
import { PostgresCatalogSettingsRepository } from './infrastructure/postgres-catalog-settings.repository.js';
import { PostgresProductRepository } from './infrastructure/postgres-product.repository.js';
import { PostgresProductRevisionRepository } from './infrastructure/postgres-product-revision.repository.js';
import { PostgresProductTranslationRepository } from './infrastructure/postgres-product-translation.repository.js';
import { FindPrice } from './application/find-price.js';
import { AdvanceBillingSubscription } from './application/advance-billing-subscription.js';
import { ChangeBillingSubscription } from './application/change-billing-subscription.js';
import { EndBillingSubscription } from './application/end-billing-subscription.js';
import { RenewDueSubscriptions } from './application/renew-due-subscriptions.js';
import { RecordBillingPurchase } from './application/record-billing-purchase.js';
import { StartBillingSubscription } from './application/start-billing-subscription.js';
import { CATALOG_EVENT_WRITER } from './infrastructure/catalog.constants.js';
import type { CatalogEventWriter } from './infrastructure/catalog.types.js';
import { PostgresCommerceStore } from './infrastructure/postgres-commerce.store.js';
import { PostgresPriceRepository } from './infrastructure/postgres-price.repository.js';

// What the worker needs from the catalog: recording the purchases and subscriptions billing
// confirmed paid, moving billing-managed subscriptions, and the prices billing's revenue journal
// measures; the products and prices billing mirrors at its provider (#437); and the sweep that
// renews or ends due autonomous subscriptions on time.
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
    {
      provide: PRODUCT_REPOSITORY,
      useFactory: (db: Database) => new PostgresProductRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PRODUCT_REVISION_REPOSITORY,
      useFactory: (db: Database) => new PostgresProductRevisionRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PRODUCT_TRANSLATION_REPOSITORY,
      useFactory: (db: Database) => new PostgresProductTranslationRepository(db),
      inject: [DATABASE],
    },
    {
      provide: CATALOG_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresCatalogSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: DescribePublication,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        translations: ProductTranslationRepository,
        prices: PriceRepository,
        settings: CatalogSettingsRepository,
      ) => new DescribePublication({ products, revisions, translations, prices, settings }),
      inject: [
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
        PRODUCT_TRANSLATION_REPOSITORY,
        PRICE_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
      ],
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
    {
      provide: RenewDueSubscriptions,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new RenewDueSubscriptions(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
  ],
  exports: [
    FindPrice,
    DescribePublication,
    RecordBillingPurchase,
    StartBillingSubscription,
    AdvanceBillingSubscription,
    ChangeBillingSubscription,
    EndBillingSubscription,
  ],
})
export class CatalogWorkerModule implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CatalogWorkerModule.name);
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    @Inject(RenewDueSubscriptions) private readonly sweep: RenewDueSubscriptions,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => this.runSweep(), SUBSCRIPTION_SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  // One sweep at a time per worker; replicas may overlap, the organization lock serializes them
  // and a sweep of an up-to-date organization changes nothing.
  private runSweep(): void {
    if (this.running) {
      return;
    }
    // Each application's subscriptions, in its scope (#324).
    this.running = forEachApplication(this.db, async (applicationId) => {
      const { failed } = await this.sweep.execute();
      for (const { organizationId, error } of failed) {
        this.logger.error({
          message: 'Subscription sweep failed for an organization',
          applicationId,
          organizationId,
          error: safeErrorMessage(error),
        });
      }
    })
      .then((failed) => {
        for (const { applicationId, error } of failed) {
          this.logger.error({
            message: 'Subscription sweep failed for an application',
            applicationId,
            error: safeErrorMessage(error),
          });
        }
      })
      .catch((error: unknown) => {
        this.logger.error({ message: 'Subscription sweep failed', error: safeErrorMessage(error) });
      })
      .finally(() => {
        this.running = undefined;
      });
  }
}
