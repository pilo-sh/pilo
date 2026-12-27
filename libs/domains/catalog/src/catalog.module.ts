import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { DescribeCustomersCommerce } from './application/describe-customers-commerce.js';
import { PostgresCustomerCommerceReader } from './infrastructure/postgres-customer-commerce.reader.js';
import { AddPrice } from './application/add-price.js';
import { BrowseCatalog } from './application/browse-catalog.js';
import { CancelSubscription, ResumeSubscription } from './application/cancel-subscription.js';
import { ChangeSubscription } from './application/change-subscription.js';
import { CommerceEngine } from './application/commerce-engine.js';
import { CreateMarket } from './application/create-market.js';
import { CreateProduct } from './application/create-product.js';
import { CreateProductGroup } from './application/create-product-group.js';
import { DeleteProduct } from './application/delete-product.js';
import { DeleteProductGroup } from './application/delete-product-group.js';
import { DeleteProductTranslation } from './application/delete-product-translation.js';
import { DescribeOrganizationCommerce } from './application/describe-organization-commerce.js';
import { DescribeOffer } from './application/describe-offer.js';
import { DraftProducts } from './application/draft-products.js';
import { DescribePublication } from './application/describe-publication.js';
import { FindPrice } from './application/find-price.js';
import { FindProducts } from './application/find-products.js';
import { ListSalesPurchases } from './application/list-sales-purchases.js';
import { ListSalesSubscriptions } from './application/list-sales-subscriptions.js';
import { PrepareBillingChange } from './application/prepare-billing-change.js';
import { PrepareBillingSale } from './application/prepare-billing-sale.js';
import { RecordBillingPurchase } from './application/record-billing-purchase.js';
import { GetCatalogSettings } from './application/get-catalog-settings.js';
import { GetMyOrganizationCommerce } from './application/get-my-organization-commerce.js';
import { GetProduct } from './application/get-product.js';
import { ListMarkets } from './application/list-markets.js';
import { ListOrganizationAllocations } from './application/list-organization-allocations.js';
import { ListProductGroups } from './application/list-product-groups.js';
import { ListProducts } from './application/list-products.js';
import { GetProductCustomers } from './application/get-product-customers.js';
import { MigrateRevision } from './application/migrate-revision.js';
import { PreviewRevisionMigration } from './application/preview-revision-migration.js';
import { ProductViews } from './application/product-views.js';
import { PublishRevision } from './application/publish-revision.js';
import { PurchaseProduct } from './application/purchase-product.js';
import { PutProductTranslation } from './application/put-product-translation.js';
import { RefundPurchase } from './application/refund-purchase.js';
import { UpdatePrice } from './application/update-price.js';
import { Subscribe } from './application/subscribe.js';
import { UpdateCatalogSettings } from './application/update-catalog-settings.js';
import { UpdateMarket } from './application/update-market.js';
import { UpdateProduct } from './application/update-product.js';
import { UpdateProductGroup } from './application/update-product-group.js';
import {
  CATALOG_CUSTOMER_DIRECTORY,
  CATALOG_ORGANIZATION_DIRECTORY,
  CATALOG_PAYMENT_HEALTH,
  CATALOG_PRODUCT_CHANGES,
  CUSTOMER_COMMERCE_READER,
  CATALOG_SUBSCRIPTION_DISCOUNTS,
  CATALOG_SUBSCRIPTION_PROVIDERS,
  CATALOG_PERSON_RESOLVER,
  CATALOG_SETTINGS_REPOSITORY,
  COMMERCE_STORE,
  MARKET_REPOSITORY,
  PRODUCT_GROUP_REPOSITORY,
  PRODUCT_REPOSITORY,
  PRODUCT_REVISION_REPOSITORY,
  PRODUCT_TRANSLATION_REPOSITORY,
  PRICE_REPOSITORY,
} from './application/catalog.constants.js';
import type {
  CatalogSettingsRepository,
  CommerceStore,
  MarketRepository,
  ProductGroupRepository,
  ProductRepository,
  ProductRevisionRepository,
  ProductTranslationRepository,
  CustomerDirectory,
  OrganizationDirectory,
  PaymentHealth,
  ProductChanges,
  CustomerCommerceReader,
  SubscriptionDiscounts,
  SubscriptionProviders,
  PersonResolver,
  PriceRepository,
} from './application/catalog.types.js';
import { PostgresCatalogSettingsRepository } from './infrastructure/postgres-catalog-settings.repository.js';
import { CATALOG_EVENT_WRITER } from './infrastructure/catalog.constants.js';
import type { CatalogEventWriter } from './infrastructure/catalog.types.js';
import { PostgresCommerceStore } from './infrastructure/postgres-commerce.store.js';
import { PostgresMarketRepository } from './infrastructure/postgres-market.repository.js';
import { PostgresProductGroupRepository } from './infrastructure/postgres-product-group.repository.js';
import { PostgresProductRepository } from './infrastructure/postgres-product.repository.js';
import { PostgresProductRevisionRepository } from './infrastructure/postgres-product-revision.repository.js';
import { PostgresProductTranslationRepository } from './infrastructure/postgres-product-translation.repository.js';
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
      provide: PRICE_REPOSITORY,
      useFactory: (db: Database) => new PostgresPriceRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PRODUCT_GROUP_REPOSITORY,
      useFactory: (db: Database) => new PostgresProductGroupRepository(db),
      inject: [DATABASE],
    },
    {
      provide: MARKET_REPOSITORY,
      useFactory: (db: Database) => new PostgresMarketRepository(db),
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
      provide: COMMERCE_STORE,
      useFactory: (db: Database, events: CatalogEventWriter) =>
        new PostgresCommerceStore(db, events),
      inject: [DATABASE, CATALOG_EVENT_WRITER],
    },
    { provide: CommerceEngine, useFactory: () => new CommerceEngine() },
    {
      provide: ProductViews,
      useFactory: (
        revisions: ProductRevisionRepository,
        prices: PriceRepository,
        groups: ProductGroupRepository,
        markets: MarketRepository,
        translations: ProductTranslationRepository,
      ) => new ProductViews({ revisions, prices, groups, markets, translations }),
      inject: [
        PRODUCT_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        PRODUCT_GROUP_REPOSITORY,
        MARKET_REPOSITORY,
        PRODUCT_TRANSLATION_REPOSITORY,
      ],
    },
    {
      provide: CreateProduct,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        groups: ProductGroupRepository,
      ) => new CreateProduct(products, revisions, groups),
      inject: [PRODUCT_REPOSITORY, PRODUCT_REVISION_REPOSITORY, PRODUCT_GROUP_REPOSITORY],
    },
    {
      provide: ListProducts,
      useFactory: (products: ProductRepository, views: ProductViews) =>
        new ListProducts(products, views),
      inject: [PRODUCT_REPOSITORY, ProductViews],
    },
    {
      provide: GetProductCustomers,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        prices: PriceRepository,
        store: CommerceStore,
      ) => new GetProductCustomers(products, revisions, prices, store),
      inject: [PRODUCT_REPOSITORY, PRODUCT_REVISION_REPOSITORY, PRICE_REPOSITORY, COMMERCE_STORE],
    },
    {
      provide: GetProduct,
      useFactory: (products: ProductRepository, views: ProductViews) =>
        new GetProduct(products, views),
      inject: [PRODUCT_REPOSITORY, ProductViews],
    },
    {
      provide: UpdateProduct,
      useFactory: (
        products: ProductRepository,
        groups: ProductGroupRepository,
        changes: ProductChanges,
      ) => new UpdateProduct(products, groups, undefined, changes),
      inject: [PRODUCT_REPOSITORY, PRODUCT_GROUP_REPOSITORY, CATALOG_PRODUCT_CHANGES],
    },
    {
      provide: DeleteProduct,
      useFactory: (products: ProductRepository, changes: ProductChanges) =>
        new DeleteProduct(products, changes),
      inject: [PRODUCT_REPOSITORY, CATALOG_PRODUCT_CHANGES],
    },
    {
      provide: PublishRevision,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        changes: ProductChanges,
      ) => new PublishRevision(products, revisions, undefined, changes),
      inject: [PRODUCT_REPOSITORY, PRODUCT_REVISION_REPOSITORY, CATALOG_PRODUCT_CHANGES],
    },
    {
      provide: PreviewRevisionMigration,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        store: CommerceStore,
        customers: CustomerDirectory,
      ) => new PreviewRevisionMigration(products, revisions, store, customers),
      inject: [
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
        COMMERCE_STORE,
        CATALOG_CUSTOMER_DIRECTORY,
      ],
    },
    {
      provide: MigrateRevision,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        store: CommerceStore,
        engine: CommerceEngine,
      ) => new MigrateRevision(products, revisions, store, engine),
      inject: [PRODUCT_REPOSITORY, PRODUCT_REVISION_REPOSITORY, COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: AddPrice,
      useFactory: (
        products: ProductRepository,
        prices: PriceRepository,
        markets: MarketRepository,
      ) => new AddPrice(products, prices, markets),
      inject: [PRODUCT_REPOSITORY, PRICE_REPOSITORY, MARKET_REPOSITORY],
    },
    {
      provide: UpdatePrice,
      useFactory: (prices: PriceRepository, markets: MarketRepository, changes: ProductChanges) =>
        new UpdatePrice(prices, markets, undefined, changes),
      inject: [PRICE_REPOSITORY, MARKET_REPOSITORY, CATALOG_PRODUCT_CHANGES],
    },
    {
      provide: GetCatalogSettings,
      useFactory: (settings: CatalogSettingsRepository, groups: ProductGroupRepository) =>
        new GetCatalogSettings(settings, groups),
      inject: [CATALOG_SETTINGS_REPOSITORY, PRODUCT_GROUP_REPOSITORY],
    },
    {
      provide: UpdateCatalogSettings,
      useFactory: (settings: CatalogSettingsRepository, groups: ProductGroupRepository) =>
        new UpdateCatalogSettings(settings, groups),
      inject: [CATALOG_SETTINGS_REPOSITORY, PRODUCT_GROUP_REPOSITORY],
    },
    {
      provide: CreateProductGroup,
      useFactory: (groups: ProductGroupRepository) => new CreateProductGroup(groups),
      inject: [PRODUCT_GROUP_REPOSITORY],
    },
    {
      provide: ListProductGroups,
      useFactory: (groups: ProductGroupRepository) => new ListProductGroups(groups),
      inject: [PRODUCT_GROUP_REPOSITORY],
    },
    {
      provide: UpdateProductGroup,
      useFactory: (
        groups: ProductGroupRepository,
        products: ProductRepository,
        prices: PriceRepository,
      ) => new UpdateProductGroup(groups, products, prices),
      inject: [PRODUCT_GROUP_REPOSITORY, PRODUCT_REPOSITORY, PRICE_REPOSITORY],
    },
    {
      provide: DeleteProductGroup,
      useFactory: (groups: ProductGroupRepository) => new DeleteProductGroup(groups),
      inject: [PRODUCT_GROUP_REPOSITORY],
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
      provide: PutProductTranslation,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        translations: ProductTranslationRepository,
        settings: CatalogSettingsRepository,
        changes: ProductChanges,
      ) =>
        new PutProductTranslation(products, revisions, translations, settings, undefined, changes),
      inject: [
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
        PRODUCT_TRANSLATION_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
        CATALOG_PRODUCT_CHANGES,
      ],
    },
    {
      provide: DeleteProductTranslation,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        translations: ProductTranslationRepository,
        changes: ProductChanges,
      ) => new DeleteProductTranslation(products, revisions, translations, changes),
      inject: [
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
        PRODUCT_TRANSLATION_REPOSITORY,
        CATALOG_PRODUCT_CHANGES,
      ],
    },
    {
      provide: BrowseCatalog,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        prices: PriceRepository,
        groups: ProductGroupRepository,
        markets: MarketRepository,
        translations: ProductTranslationRepository,
        settings: CatalogSettingsRepository,
      ) =>
        new BrowseCatalog({ products, revisions, prices, groups, markets, translations, settings }),
      inject: [
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        PRODUCT_GROUP_REPOSITORY,
        MARKET_REPOSITORY,
        PRODUCT_TRANSLATION_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
      ],
    },
    {
      provide: Subscribe,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        prices: PriceRepository,
        store: CommerceStore,
        engine: CommerceEngine,
        organizations: OrganizationDirectory,
      ) => new Subscribe({ products, revisions, prices, store, engine, organizations }),
      inject: [
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        COMMERCE_STORE,
        CommerceEngine,
        CATALOG_ORGANIZATION_DIRECTORY,
      ],
    },
    {
      provide: PurchaseProduct,
      useFactory: (
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        prices: PriceRepository,
        store: CommerceStore,
        engine: CommerceEngine,
        organizations: OrganizationDirectory,
      ) => new PurchaseProduct({ products, revisions, prices, store, engine, organizations }),
      inject: [
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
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
      provide: ResumeSubscription,
      useFactory: (store: CommerceStore, engine: CommerceEngine) =>
        new ResumeSubscription(store, engine),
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
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        prices: PriceRepository,
        store: CommerceStore,
        engine: CommerceEngine,
      ) => new PrepareBillingSale({ products, revisions, prices, store, engine }),
      inject: [
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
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
      provide: DescribeOffer,
      useFactory: (
        prices: PriceRepository,
        products: ProductRepository,
        markets: MarketRepository,
      ) => new DescribeOffer({ prices, products, markets }),
      inject: [PRICE_REPOSITORY, PRODUCT_REPOSITORY, MARKET_REPOSITORY],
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
    {
      provide: DraftProducts,
      useFactory: (
        products: ProductRepository,
        createProduct: CreateProduct,
        addPrice: AddPrice,
        deleteProduct: DeleteProduct,
        updatePrice: UpdatePrice,
      ) => new DraftProducts({ products, createProduct, addPrice, deleteProduct, updatePrice }),
      inject: [PRODUCT_REPOSITORY, CreateProduct, AddPrice, DeleteProduct, UpdatePrice],
    },
    {
      provide: FindProducts,
      useFactory: (products: ProductRepository, prices: PriceRepository) =>
        new FindProducts(products, prices),
      inject: [PRODUCT_REPOSITORY, PRICE_REPOSITORY],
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
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        prices: PriceRepository,
        groups: ProductGroupRepository,
        markets: MarketRepository,
        settings: CatalogSettingsRepository,
        engine: CommerceEngine,
        customers: CustomerDirectory,
        payments: PaymentHealth,
        discounts: SubscriptionDiscounts,
      ) =>
        new ListSalesSubscriptions(
          store,
          { products, revisions, prices, groups, markets, settings },
          engine,
          customers,
          payments,
          discounts,
        ),
      inject: [
        COMMERCE_STORE,
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        PRODUCT_GROUP_REPOSITORY,
        MARKET_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
        CommerceEngine,
        CATALOG_CUSTOMER_DIRECTORY,
        CATALOG_PAYMENT_HEALTH,
        CATALOG_SUBSCRIPTION_DISCOUNTS,
      ],
    },
    {
      provide: ListSalesPurchases,
      useFactory: (
        store: CommerceStore,
        products: ProductRepository,
        revisions: ProductRevisionRepository,
        prices: PriceRepository,
        groups: ProductGroupRepository,
        markets: MarketRepository,
        settings: CatalogSettingsRepository,
        engine: CommerceEngine,
        customers: CustomerDirectory,
      ) =>
        new ListSalesPurchases(
          store,
          { products, revisions, prices, groups, markets, settings },
          engine,
          customers,
        ),
      inject: [
        COMMERCE_STORE,
        PRODUCT_REPOSITORY,
        PRODUCT_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        PRODUCT_GROUP_REPOSITORY,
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
        discounts: SubscriptionDiscounts,
      ) => new DescribeOrganizationCommerce(store, engine, organizations, providers, discounts),
      inject: [
        COMMERCE_STORE,
        CommerceEngine,
        CATALOG_ORGANIZATION_DIRECTORY,
        CATALOG_SUBSCRIPTION_PROVIDERS,
        CATALOG_SUBSCRIPTION_DISCOUNTS,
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
    DescribeOffer,
    DescribePublication,
    DraftProducts,
    FindProducts,
    PrepareBillingChange,
    PrepareBillingSale,
    RecordBillingPurchase,
  ],
})
export class CatalogModule {}
