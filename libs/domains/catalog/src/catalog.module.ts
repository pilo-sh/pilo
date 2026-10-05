import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { AddPrice } from './application/add-price.js';
import { CancelSubscription } from './application/cancel-subscription.js';
import { CreateOffer } from './application/create-offer.js';
import { DeleteOffer } from './application/delete-offer.js';
import { DescribeOrganizationCommerce } from './application/describe-organization-commerce.js';
import { GetCatalogSettings } from './application/get-catalog-settings.js';
import { GetMyOrganizationCommerce } from './application/get-my-organization-commerce.js';
import { GetOffer } from './application/get-offer.js';
import { ListOffers } from './application/list-offers.js';
import { MigrateRevision } from './application/migrate-revision.js';
import { PublishRevision } from './application/publish-revision.js';
import { RefundPurchase } from './application/refund-purchase.js';
import { SetPriceActive } from './application/set-price-active.js';
import { UpdateCatalogSettings } from './application/update-catalog-settings.js';
import { UpdateOffer } from './application/update-offer.js';
import { ChangeSubscription } from './application/change-subscription.js';
import { CommerceEngine } from './application/commerce-engine.js';
import { PurchaseOffer } from './application/purchase-offer.js';
import { Subscribe } from './application/subscribe.js';
import {
  CATALOG_ORGANIZATION_DIRECTORY,
  CATALOG_PERSON_RESOLVER,
  CATALOG_SETTINGS_REPOSITORY,
  COMMERCE_STORE,
  OFFER_REPOSITORY,
  OFFER_REVISION_REPOSITORY,
  PRICE_REPOSITORY,
} from './application/catalog.constants.js';
import type {
  CatalogSettingsRepository,
  CommerceStore,
  OfferRepository,
  OfferRevisionRepository,
  OrganizationDirectory,
  PersonResolver,
  PriceRepository,
} from './application/catalog.types.js';
import { PostgresCatalogSettingsRepository } from './infrastructure/postgres-catalog-settings.repository.js';
import { PostgresCommerceStore } from './infrastructure/postgres-commerce.store.js';
import { PostgresOfferRevisionRepository } from './infrastructure/postgres-offer-revision.repository.js';
import { PostgresOfferRepository } from './infrastructure/postgres-offer.repository.js';
import { PostgresPriceRepository } from './infrastructure/postgres-price.repository.js';
import { CatalogAdminController } from './presentation/http/catalog-admin.controller.js';
import { CommerceAdminController } from './presentation/http/commerce-admin.controller.js';
import { CommerceController } from './presentation/http/commerce.controller.js';

// Use cases stay framework-free: they are wired here with factories. CATALOG_PERSON_RESOLVER
// (identity) and CATALOG_ORGANIZATION_DIRECTORY (organizations) are provided by apps/api
// bridges.
@Module({
  controllers: [CatalogAdminController, CommerceAdminController, CommerceController],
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
      provide: CATALOG_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresCatalogSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: COMMERCE_STORE,
      useFactory: (db: Database) => new PostgresCommerceStore(db),
      inject: [DATABASE],
    },
    {
      provide: CommerceEngine,
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        settings: CatalogSettingsRepository,
      ) => new CommerceEngine(offers, revisions, prices, settings),
      inject: [
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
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
      useFactory: (
        offers: OfferRepository,
        revisions: OfferRevisionRepository,
        prices: PriceRepository,
        settings: CatalogSettingsRepository,
        store: CommerceStore,
        engine: CommerceEngine,
      ) => new ChangeSubscription({ offers, revisions, prices, settings, store, engine }),
      inject: [
        OFFER_REPOSITORY,
        OFFER_REVISION_REPOSITORY,
        PRICE_REPOSITORY,
        CATALOG_SETTINGS_REPOSITORY,
        COMMERCE_STORE,
        CommerceEngine,
      ],
    },
    {
      provide: CreateOffer,
      useFactory: (
        offerRepository: OfferRepository,
        offerRevisionRepository: OfferRevisionRepository,
      ) => new CreateOffer(offerRepository, offerRevisionRepository),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY],
    },
    {
      provide: ListOffers,
      useFactory: (
        offerRepository: OfferRepository,
        offerRevisionRepository: OfferRevisionRepository,
        priceRepository: PriceRepository,
      ) => new ListOffers(offerRepository, offerRevisionRepository, priceRepository),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY, PRICE_REPOSITORY],
    },
    {
      provide: GetOffer,
      useFactory: (
        offerRepository: OfferRepository,
        offerRevisionRepository: OfferRevisionRepository,
        priceRepository: PriceRepository,
      ) => new GetOffer(offerRepository, offerRevisionRepository, priceRepository),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY, PRICE_REPOSITORY],
    },
    {
      provide: UpdateOffer,
      useFactory: (offerRepository: OfferRepository) => new UpdateOffer(offerRepository),
      inject: [OFFER_REPOSITORY],
    },
    {
      provide: DeleteOffer,
      useFactory: (offerRepository: OfferRepository) => new DeleteOffer(offerRepository),
      inject: [OFFER_REPOSITORY],
    },
    {
      provide: PublishRevision,
      useFactory: (
        offerRepository: OfferRepository,
        offerRevisionRepository: OfferRevisionRepository,
      ) => new PublishRevision(offerRepository, offerRevisionRepository),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY],
    },
    {
      provide: MigrateRevision,
      useFactory: (
        offerRepository: OfferRepository,
        offerRevisionRepository: OfferRevisionRepository,
        commerceStore: CommerceStore,
        commerceEngine: CommerceEngine,
      ) =>
        new MigrateRevision(
          offerRepository,
          offerRevisionRepository,
          commerceStore,
          commerceEngine,
        ),
      inject: [OFFER_REPOSITORY, OFFER_REVISION_REPOSITORY, COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: AddPrice,
      useFactory: (offerRepository: OfferRepository, priceRepository: PriceRepository) =>
        new AddPrice(offerRepository, priceRepository),
      inject: [OFFER_REPOSITORY, PRICE_REPOSITORY],
    },
    {
      provide: SetPriceActive,
      useFactory: (priceRepository: PriceRepository) => new SetPriceActive(priceRepository),
      inject: [PRICE_REPOSITORY],
    },
    {
      provide: GetCatalogSettings,
      useFactory: (
        catalogSettingsRepository: CatalogSettingsRepository,
        offerRepository: OfferRepository,
      ) => new GetCatalogSettings(catalogSettingsRepository, offerRepository),
      inject: [CATALOG_SETTINGS_REPOSITORY, OFFER_REPOSITORY],
    },
    {
      provide: UpdateCatalogSettings,
      useFactory: (
        catalogSettingsRepository: CatalogSettingsRepository,
        offerRepository: OfferRepository,
        priceRepository: PriceRepository,
      ) => new UpdateCatalogSettings(catalogSettingsRepository, offerRepository, priceRepository),
      inject: [CATALOG_SETTINGS_REPOSITORY, OFFER_REPOSITORY, PRICE_REPOSITORY],
    },
    {
      provide: CancelSubscription,
      useFactory: (commerceStore: CommerceStore, commerceEngine: CommerceEngine) =>
        new CancelSubscription(commerceStore, commerceEngine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: RefundPurchase,
      useFactory: (commerceStore: CommerceStore, commerceEngine: CommerceEngine) =>
        new RefundPurchase(commerceStore, commerceEngine),
      inject: [COMMERCE_STORE, CommerceEngine],
    },
    {
      provide: DescribeOrganizationCommerce,
      useFactory: (
        commerceStore: CommerceStore,
        commerceEngine: CommerceEngine,
        organizationDirectory: OrganizationDirectory,
      ) => new DescribeOrganizationCommerce(commerceStore, commerceEngine, organizationDirectory),
      inject: [COMMERCE_STORE, CommerceEngine, CATALOG_ORGANIZATION_DIRECTORY],
    },
    {
      provide: GetMyOrganizationCommerce,
      useFactory: (
        personResolver: PersonResolver,
        organizationDirectory: OrganizationDirectory,
        describeOrganizationCommerce: DescribeOrganizationCommerce,
      ) =>
        new GetMyOrganizationCommerce(
          personResolver,
          organizationDirectory,
          describeOrganizationCommerce,
        ),
      inject: [
        CATALOG_PERSON_RESOLVER,
        CATALOG_ORGANIZATION_DIRECTORY,
        DescribeOrganizationCommerce,
      ],
    },
  ],
})
export class CatalogModule {}
