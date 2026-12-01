import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { DescribeCustomersCommerce } from './application/describe-customers-commerce.js';
import { PostgresCustomerCommerceReader } from './infrastructure/postgres-customer-commerce.reader.js';
import { AddPrice } from './application/add-price.js';
import { BrowseCatalog } from './application/browse-catalog.js';
import { CancelSubscription } from './application/cancel-subscription.js';
import { ChangeSubscription } from './application/change-subscription.js';
import { CommerceEngine } from './application/commerce-engine.js';
import { CreateMarket } from './application/create-market.js';
import { CreateOffer } from './application/create-offer.js';
import { CreateOfferGroup } from './application/create-offer-group.js';
import { DeleteOffer } from './application/delete-offer.js';
import { DeleteOfferGroup } from './application/delete-offer-group.js';
import { DeleteOfferTranslation } from './application/delete-offer-translation.js';
import { DescribeOrganizationCommerce } from './application/describe-organization-commerce.js';
import { FindPrice } from './application/find-price.js';
import { ListSalesPurchases } from './application/list-sales-purchases.js';
import { ListSalesSubscriptions } from './application/list-sales-subscriptions.js';
import { PrepareBillingChange } from './application/prepare-billing-change.js';
import { PrepareBillingSale } from './application/prepare-billing-sale.js';
import { RecordBillingPurchase } from './application/record-billing-purchase.js';
import { GetCatalogSettings } from './application/get-catalog-settings.js';
import { GetMyOrganizationCommerce } from './application/get-my-organization-commerce.js';
import { GetOffer } from './application/get-offer.js';
import { ListMarkets } from './application/list-markets.js';
import { ListOrganizationAllocations } from './application/list-organization-allocations.js';
import { ListOfferGroups } from './application/list-offer-groups.js';
import { ListOffers } from './application/list-offers.js';
import { MigrateRevision } from './application/migrate-revision.js';
import { OfferViews } from './application/offer-views.js';
import { PublishRevision } from './application/publish-revision.js';
import { PurchaseOffer } from './application/purchase-offer.js';
import { PutOfferTranslation } from './application/put-offer-translation.js';
import { RefundPurchase } from './application/refund-purchase.js';
import { SetPriceActive } from './application/set-price-active.js';
import { Subscribe } from './application/subscribe.js';
import { UpdateCatalogSettings } from './application/update-catalog-settings.js';
import { UpdateMarket } from './application/update-market.js';
import { UpdateOffer } from './application/update-offer.js';
import { UpdateOfferGroup } from './application/update-offer-group.js';
import {
  CATALOG_CUSTOMER_DIRECTORY,
  CATALOG_ORGANIZATION_DIRECTORY,
  CATALOG_PAYMENT_HEALTH,
  CUSTOMER_COMMERCE_READER,
  CATALOG_SUBSCRIPTION_PROVIDERS,
  CATALOG_PERSON_RESOLVER,
  CATALOG_SETTINGS_REPOSITORY,
  COMMERCE_STORE,
  MARKET_REPOSITORY,
  OFFER_GROUP_REPOSITORY,
  OFFER_REPOSITORY,
  OFFER_REVISION_REPOSITORY,
  OFFER_TRANSLATION_REPOSITORY,
  PRICE_REPOSITORY,
} from './application/catalog.constants.js';
import type {
  CatalogSettingsRepository,
  CommerceStore,
  MarketRepository,
  OfferGroupRepository,
  OfferRepository,
  OfferRevisionRepository,
  OfferTranslationRepository,
  CustomerDirectory,
  OrganizationDirectory,
  PaymentHealth,
  CustomerCommerceReader,
  SubscriptionProviders,
  PersonResolver,
  PriceRepository,
} from './application/catalog.types.js';
import { PostgresCatalogSettingsRepository } from './infrastructure/postgres-catalog-settings.repository.js';
import { PostgresCommerceStore } from './infrastructure/postgres-commerce.store.js';
import { PostgresMarketRepository } from './infrastructure/postgres-market.repository.js';
import { PostgresOfferGroupRepository } from './infrastructure/postgres-offer-group.repository.js';
import { PostgresOfferRepository } from './infrastructure/postgres-offer.repository.js';
import { PostgresOfferRevisionRepository } from './infrastructure/postgres-offer-revision.repository.js';
import { PostgresOfferTranslationRepository } from './infrastructure/postgres-offer-translation.repository.js';
import { PostgresPriceRepository } from './infrastructure/postgres-price.repository.js';
import { CatalogAdminController } from './presentation/http/catalog-admin.controller.js';
import { CatalogStructureAdminController } from './presentation/http/catalog-structure-admin.controller.js';
import { CatalogController } from './presentation/http/catalog.controller.js';
import { SalesAdminController } from './presentation/http/sales-admin.controller.js';
import { CommerceAdminController } from './presentation/http/commerce-admin.controller.js';
import { CommerceController } from './presentation/http/commerce.controller.js';

// Global, so that the apps/api bridges (also global) can use the exported use cases.
// Use cases stay framework-free: they are wired here with factories. CATALOG_PERSON_RESOLVER
// (identity) and CATALOG_ORGANIZATION_DIRECTORY (organizations) are provided by apps/api
// bridges.
@Global()
@Module({
  controllers: [
    CatalogAdminController,
    CatalogStructureAdminController,
    CommerceAdminController,
    SalesAdminController,
    CatalogController,
    CommerceController,
  ],
  providers: [
    {
      provide: OFFER_REPOSITORY,
      useFactory: (db: Database) => new PostgresOfferRepository(db),
      inject: [DATABASE],
    },
    {
      provide: OFFER_REVISION_REPOSITORY,
      useFactory: (db: Database) => new PostgresOfferRevisionRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PRICE_REPOSITORY,
      useFactory: (db: Database) => new PostgresPriceRepository(db),
      inject: [DATABASE],
    },
    {
      provide: OFFER_GROUP_REPOSITORY,
      useFactory: (db: Database) => new PostgresOfferGroupRepository(db),
      inject: [DATABASE],
    },
    {
      provide: MARKET_REPOSITORY,
      useFactory: (db: Database) => new PostgresMarketRepository(db),
      inject: [DATABASE],
    },
    {
      provide: OFFER_TRANSLATION_REPOSITORY,
      useFactory: (db: Database) => new PostgresOfferTranslationRepository(db),
      inject: [DATABASE],
    },
    {
      provide: CATALOG_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresCatalogSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: COMMERCE_STORE,
      useFactory: (db: Database) => new PostgresCommerceStore(db),
      inject: [DATABASE],
    },
    { provide: CommerceEngine, useFactory: () => new CommerceEngine() },
    {
      provide: OfferViews,
      useFactory: (
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        groups: OfferGroupRepository,
        markets: MarketRepository,
        translations: OfferTranslationRepository,
      ) => new OfferViews({ revisions, prices, groups, markets, translations }),
      inject: [
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        OFFER_GROUP_REPOSITORY,
        MARKET_REPOSITORY,
        OFFER_TRANSLATION_REPOSITORY,
      ],
    },
    {
      provide: CreateOffer,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        groups: OfferGroupRepository,
      ) => new CreateOffer(offers, revisions, groups),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY, OFFER_GROUP_REPOSITORY],
    },
    {
      provide: ListOffers,
      useFactory: (offers: OfferRepository, views: OfferViews) => new ListOffers(offers, views),
      inject: [OFFER_REPOSITORY, OfferViews],
    },
    {
      provide: GetOffer,
      useFactory: (offers: OfferRepository, views: OfferViews) => new GetOffer(offers, views),
      inject: [OFFER_REPOSITORY, OfferViews],
    },
    {
      provide: UpdateOffer,
      useFactory: (offers: OfferRepository, groups: OfferGroupRepository) =>
        new UpdateOffer(offers, groups),
      inject: [OFFER_REPOSITORY, OFFER_GROUP_REPOSITORY],
    },
    {
      provide: DeleteOffer,
      useFactory: (offers: OfferRepository) => new DeleteOffer(offers),
      inject: [OFFER_REPOSITORY],
    },
    {
      provide: PublishRevision,
      useFactory: (offers: OfferRepository, revisions: OfferRevisionRepository) =>
        new PublishRevision(offers, revisions),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY],
    },
    {
      provide: MigrateRevision,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        store: CommerceStore,
        engine: CommerceEngine,
      ) => new MigrateRevision(offers, revisions, store, engine),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY, COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: AddPrice,
      useFactory: (offers: OfferRepository, prices: PriceRepository, markets: MarketRepository) =>
        new AddPrice(offers, prices, markets),
      inject: [OFFER_REPOSITORY, PRICE_REPOSITORY, MARKET_REPOSITORY],
    },
    {
      provide: SetPriceActive,
      useFactory: (prices: PriceRepository, markets: MarketRepository) =>
        new SetPriceActive(prices, markets),
      inject: [PRICE_REPOSITORY, MARKET_REPOSITORY],
    },
    {
      provide: GetCatalogSettings,
      useFactory: (settings: CatalogSettingsRepository, groups: OfferGroupRepository) =>
        new GetCatalogSettings(settings, groups),
      inject: [CATALOG_SETTINGS_REPOSITORY, OFFER_GROUP_REPOSITORY],
    },
    {
      provide: UpdateCatalogSettings,
      useFactory: (settings: CatalogSettingsRepository, groups: OfferGroupRepository) =>
        new UpdateCatalogSettings(settings, groups),
      inject: [CATALOG_SETTINGS_REPOSITORY, OFFER_GROUP_REPOSITORY],
    },
    {
      provide: CreateOfferGroup,
      useFactory: (groups: OfferGroupRepository) => new CreateOfferGroup(groups),
      inject: [OFFER_GROUP_REPOSITORY],
    },
    {
      provide: ListOfferGroups,
      useFactory: (groups: OfferGroupRepository) => new ListOfferGroups(groups),
      inject: [OFFER_GROUP_REPOSITORY],
    },
    {
      provide: UpdateOfferGroup,
      useFactory: (
        groups: OfferGroupRepository,
        offers: OfferRepository,
        prices: PriceRepository,
      ) => new UpdateOfferGroup(groups, offers, prices),
      inject: [OFFER_GROUP_REPOSITORY, OFFER_REPOSITORY, PRICE_REPOSITORY],
    },
    {
      provide: DeleteOfferGroup,
      useFactory: (groups: OfferGroupRepository) => new DeleteOfferGroup(groups),
      inject: [OFFER_GROUP_REPOSITORY],
    },
    {
      provide: CreateMarket,
      useFactory: (markets: MarketRepository) => new CreateMarket(markets),
      inject: [MARKET_REPOSITORY],
    },
    {
      provide: ListMarkets,
      useFactory: (markets: MarketRepository) => new ListMarkets(markets),
      inject: [MARKET_REPOSITORY],
    },
    {
      provide: UpdateMarket,
      useFactory: (markets: MarketRepository) => new UpdateMarket(markets),
      inject: [MARKET_REPOSITORY],
    },
    {
      provide: PutOfferTranslation,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        translations: OfferTranslationRepository,
        settings: CatalogSettingsRepository,
      ) => new PutOfferTranslation(offers, revisions, translations, settings),
      inject: [
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        OFFER_TRANSLATION_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
      ],
    },
    {
      provide: DeleteOfferTranslation,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        translations: OfferTranslationRepository,
      ) => new DeleteOfferTranslation(offers, revisions, translations),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY, OFFER_TRANSLATION_REPOSITORY],
    },
    {
      provide: BrowseCatalog,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        groups: OfferGroupRepository,
        markets: MarketRepository,
        translations: OfferTranslationRepository,
        settings: CatalogSettingsRepository,
      ) =>
        new BrowseCatalog({ offers, revisions, prices, groups, markets, translations, settings }),
      inject: [
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        OFFER_GROUP_REPOSITORY,
        MARKET_REPOSITORY,
        OFFER_TRANSLATION_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
      ],
    },
    {
      provide: Subscribe,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        store: CommerceStore,
        engine: CommerceEngine,
        organizations: OrganizationDirectory,
      ) => new Subscribe({ offers, revisions, prices, store, engine, organizations }),
      inject: [
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        COMMERCE_STORE,
        CommerceEngine,
        CATALOG_ORGANIZATION_DIRECTORY,
      ],
    },
    {
      provide: PurchaseOffer,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        store: CommerceStore,
        engine: CommerceEngine,
        organizations: OrganizationDirectory,
      ) => new PurchaseOffer({ offers, revisions, prices, store, engine, organizations }),
      inject: [
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        COMMERCE_STORE,
        CommerceEngine,
        CATALOG_ORGANIZATION_DIRECTORY,
      ],
    },
    {
      provide: ChangeSubscription,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new ChangeSubscription({ store, engine }),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: CancelSubscription,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new CancelSubscription(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: RefundPurchase,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new RefundPurchase(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: PrepareBillingChange,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new PrepareBillingChange(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: PrepareBillingSale,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        store: CommerceStore,
        engine: CommerceEngine,
      ) => new PrepareBillingSale({ offers, revisions, prices, store, engine }),
      inject: [
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        COMMERCE_STORE,
        CommerceEngine,
      ],
    },
    {
      provide: RecordBillingPurchase,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new RecordBillingPurchase(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: FindPrice,
      useFactory: (prices: PriceRepository) => new FindPrice(prices),
      inject: [PRICE_REPOSITORY],
    },
    {
      provide: ListOrganizationAllocations,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new ListOrganizationAllocations(store, engine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: CUSTOMER_COMMERCE_READER,
      useFactory: (db: Database) => new PostgresCustomerCommerceReader(db),
      inject: [DATABASE],
    },
    {
      provide: DescribeCustomersCommerce,
      useFactory: (reader: CustomerCommerceReader, payments: PaymentHealth) =>
        new DescribeCustomersCommerce(reader, payments),
      inject: [CUSTOMER_COMMERCE_READER, CATALOG_PAYMENT_HEALTH],
    },
    {
      provide: ListSalesSubscriptions,
      useFactory: (
        store: CommerceStore,
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        groups: OfferGroupRepository,
        markets: MarketRepository,
        settings: CatalogSettingsRepository,
        engine: CommerceEngine,
        customers: CustomerDirectory,
        payments: PaymentHealth,
      ) =>
        new ListSalesSubscriptions(
          store,
          { offers, revisions, prices, groups, markets, settings },
          engine,
          customers,
          payments,
        ),
      inject: [
        COMMERCE_STORE,
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        OFFER_GROUP_REPOSITORY,
        MARKET_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
        CommerceEngine,
        CATALOG_CUSTOMER_DIRECTORY,
        CATALOG_PAYMENT_HEALTH,
      ],
    },
    {
      provide: ListSalesPurchases,
      useFactory: (
        store: CommerceStore,
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        groups: OfferGroupRepository,
        markets: MarketRepository,
        settings: CatalogSettingsRepository,
        engine: CommerceEngine,
        customers: CustomerDirectory,
      ) =>
        new ListSalesPurchases(
          store,
          { offers, revisions, prices, groups, markets, settings },
          engine,
          customers,
        ),
      inject: [
        COMMERCE_STORE,
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        OFFER_GROUP_REPOSITORY,
        MARKET_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
        CommerceEngine,
        CATALOG_CUSTOMER_DIRECTORY,
      ],
    },
    {
      provide: DescribeOrganizationCommerce,
      useFactory: (
        store: CommerceStore,
        engine: CommerceEngine,
        organizations: OrganizationDirectory,
        providers: SubscriptionProviders,
      ) => new DescribeOrganizationCommerce(store, engine, organizations, providers),
      inject: [
        COMMERCE_STORE,
        CommerceEngine,
        CATALOG_ORGANIZATION_DIRECTORY,
        CATALOG_SUBSCRIPTION_PROVIDERS,
      ],
    },
    {
      provide: GetMyOrganizationCommerce,
      useFactory: (
        persons: PersonResolver,
        organizations: OrganizationDirectory,
        describe: DescribeOrganizationCommerce,
      ) => new GetMyOrganizationCommerce(persons, organizations, describe),
      inject: [
        CATALOG_PERSON_RESOLVER,
        CATALOG_ORGANIZATION_DIRECTORY,
        DescribeOrganizationCommerce,
      ],
    },
  ],
  exports: [
    DescribeCustomersCommerce,
    ListOrganizationAllocations,
    FindPrice,
    PrepareBillingChange,
    PrepareBillingSale,
    RecordBillingPurchase,
  ],
})
export class CatalogModule {}
