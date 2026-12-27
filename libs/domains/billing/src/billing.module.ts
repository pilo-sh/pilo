import { ListPastDueSubscriptions } from './application/list-past-due-subscriptions.js';
import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database, runInApplication } from '@pilo/database';
import { GetAnalytics } from './application/get-analytics.js';
import { ListOrganizationMrr } from './application/list-organization-mrr.js';
import { ListSubscriptionDiscounts } from './application/list-subscription-discounts.js';
import { ListSubscriptionProviders } from './application/list-subscription-providers.js';
import { PostgresRevenueReader } from './infrastructure/postgres-revenue.reader.js';
import { SECRET_CIPHER, type SecretCipher } from '@pilo/encryption';
import { JOB_QUEUE, type JobQueue } from '@pilo/jobs';
import {
  BILLING_CATALOG_PRICES,
  BILLING_CATALOG_OFFERS,
  BILLING_CATALOG_PRODUCTS,
  BILLING_CATALOG_PUBLICATIONS,
  BILLING_CATALOG_DRAFTS,
  IMPORTED_PRODUCT_REPOSITORY,
  PRODUCT_TAX_CODE_REPOSITORY,
  PROVIDER_PRODUCT_REPOSITORY,
  CHECKOUT_LINK_REPOSITORY,
  DISCOUNT_REPOSITORY,
  BILLING_CATALOG_SALES,
  BILLING_CUSTOMER_DIRECTORY,
  BILLING_ORGANIZATION_DIRECTORY,
  BILLING_PERSON_RESOLVER,
  BILLING_PROVIDERS_REGISTRY,
  BILLING_SETTINGS_REPOSITORY,
  PRICE_MAPPING_REPOSITORY,
  PROVIDER_CONFIGURATION_REPOSITORY,
  REVENUE_READER,
  SALES_STORE,
  WEBHOOK_EVENT_REPOSITORY,
} from './application/billing.constants.js';
import type {
  BillingProvidersRegistry,
  BillingSettingsRepository,
  CatalogPrices,
  CatalogSales,
  CustomerDirectory,
  OrganizationDirectory,
  PersonResolver,
  SalesStore,
  RevenueReader,
  PriceMappingRepository,
  ProviderConfigurationRepository,
  WebhookEventRepository,
  CatalogOffers,
  CatalogProducts,
  CheckoutLinkRepository,
  DiscountRepository,
  CatalogPublications,
  CatalogDrafts,
  ImportedProductRepository,
  ProductTaxCodeRepository,
  ProviderProductRepository,
} from './application/billing.types.js';
import { ImportProviderCatalog } from './application/import-provider-catalog.js';
import { ListProviderCatalog } from './application/list-provider-catalog.js';
import { ProductTaxCodes } from './application/product-tax-codes.js';
import { PublishCatalogPrices } from './application/publish-catalog-prices.js';
import { RequestProviderProductSync } from './application/sync-provider-product.js';
import { TaxHandlingSettings } from './application/tax-handling.js';
import { ProviderCatalogAdminController } from './presentation/http/provider-catalog-admin.controller.js';
import { CheckoutLinks } from './application/checkout-links.js';
import { ResolveCheckoutLink } from './application/resolve-checkout-link.js';
import { CheckoutLinksAdminController } from './presentation/http/checkout-links-admin.controller.js';
import { CheckoutLinksController } from './presentation/http/checkout-links.controller.js';
import { BillingAccess } from './application/billing-access.js';
import { CancelBillingSubscription } from './application/cancel-billing-subscription.js';
import { ChangeSubscriptionPlan } from './application/change-subscription-plan.js';
import { OpenBillingPortal } from './application/open-billing-portal.js';
import { ResumeBillingSubscription } from './application/resume-billing-subscription.js';
import { ListBillingSubscriptions } from './application/list-billing-subscriptions.js';
import { ConfigureBillingProvider } from './application/configure-billing-provider.js';
import { CreateCheckout } from './application/create-checkout.js';
import { GetCheckout } from './application/get-checkout.js';
import { DeletePriceMapping } from './application/delete-price-mapping.js';
import { DisconnectBillingProvider } from './application/disconnect-billing-provider.js';
import { ListProviderConfigurations } from './application/list-provider-configurations.js';
import { RetireProviderConfiguration } from './application/retire-provider-configuration.js';
import { GetBillingProvider } from './application/get-billing-provider.js';
import { GetBillingSettings } from './application/get-billing-settings.js';
import { ListPriceMappings } from './application/list-price-mappings.js';
import { Discounts } from './application/discounts.js';
import { DiscountsAdminController } from './presentation/http/discounts-admin.controller.js';
import { ListWebhookEvents } from './application/list-webhook-events.js';
import { RetryWebhookEvent } from './application/retry-webhook-event.js';
import { ProviderAccess } from './application/provider-access.js';
import { PutPriceMapping } from './application/put-price-mapping.js';
import { ReceiveWebhook } from './application/receive-webhook.js';
import { UpdateBillingSettings } from './application/update-billing-settings.js';
import { billingInfrastructureProviders } from './billing.providers.js';
import { BillingAdminController } from './presentation/http/billing-admin.controller.js';
import { BillingWebhooksController } from './presentation/http/billing-webhooks.controller.js';
import { BillingPortalController } from './presentation/http/billing-portal.controller.js';
import { BillingSubscriptionsController } from './presentation/http/billing-subscriptions.controller.js';
import { CheckoutsController } from './presentation/http/checkouts.controller.js';
import { SalesCheckoutsAdminController } from './presentation/http/sales-checkouts-admin.controller.js';
import { AnalyticsAdminController } from './presentation/http/analytics-admin.controller.js';
import { ListSalesCheckouts } from './application/list-sales-checkouts.js';

// Billing is a capability of each instance (ADR-009). Use cases stay framework-free: they are
// wired here with factories. BILLING_CATALOG_PRICES and BILLING_CATALOG_SALES (catalog),
// BILLING_PERSON_RESOLVER (identity) and BILLING_ORGANIZATION_DIRECTORY (organizations) are
// provided by apps/api bridges.
// Global: apps/api bridges read past due subscriptions for the catalog's Sales list.
@Global()
@Module({
  controllers: [
    BillingAdminController,
    BillingWebhooksController,
    CheckoutsController,
    SalesCheckoutsAdminController,
    AnalyticsAdminController,
    BillingSubscriptionsController,
    BillingPortalController,
    DiscountsAdminController,
    CheckoutLinksAdminController,
    CheckoutLinksController,
    ProviderCatalogAdminController,
  ],
  providers: [
    ...billingInfrastructureProviders(),
    {
      provide: BillingAccess,
      useFactory: (persons: PersonResolver, organizations: OrganizationDirectory) =>
        new BillingAccess(persons, organizations),
      inject: [BILLING_PERSON_RESOLVER, BILLING_ORGANIZATION_DIRECTORY],
    },
    {
      provide: CreateCheckout,
      useFactory: (
        access: BillingAccess,
        providers: ProviderAccess,
        settings: BillingSettingsRepository,
        mappings: PriceMappingRepository,
        catalog: CatalogSales,
        store: SalesStore,
        discounts: DiscountRepository,
        links: CheckoutLinkRepository,
      ) =>
        new CreateCheckout({
          access,
          providers,
          settings,
          mappings,
          catalog,
          store,
          discounts,
          links,
        }),
      inject: [
        BillingAccess,
        ProviderAccess,
        BILLING_SETTINGS_REPOSITORY,
        PRICE_MAPPING_REPOSITORY,
        BILLING_CATALOG_SALES,
        SALES_STORE,
        DISCOUNT_REPOSITORY,
        CHECKOUT_LINK_REPOSITORY,
      ],
    },
    {
      provide: ListBillingSubscriptions,
      useFactory: (access: BillingAccess, store: SalesStore) =>
        new ListBillingSubscriptions(access, store),
      inject: [BillingAccess, SALES_STORE],
    },
    {
      provide: OpenBillingPortal,
      useFactory: (
        access: BillingAccess,
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        settings: BillingSettingsRepository,
        store: SalesStore,
      ) => new OpenBillingPortal({ access, configurations, registry, cipher, settings, store }),
      inject: [
        BillingAccess,
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        BILLING_SETTINGS_REPOSITORY,
        SALES_STORE,
      ],
    },
    {
      provide: ChangeSubscriptionPlan,
      useFactory: (
        access: BillingAccess,
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        mappings: PriceMappingRepository,
        catalog: CatalogSales,
        store: SalesStore,
        queue: JobQueue,
      ) =>
        new ChangeSubscriptionPlan({
          access,
          configurations,
          registry,
          cipher,
          mappings,
          catalog,
          store,
          queue,
        }),
      inject: [
        BillingAccess,
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        PRICE_MAPPING_REPOSITORY,
        BILLING_CATALOG_SALES,
        SALES_STORE,
        JOB_QUEUE,
      ],
    },
    {
      provide: ResumeBillingSubscription,
      useFactory: (
        access: BillingAccess,
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        store: SalesStore,
        queue: JobQueue,
      ) =>
        new ResumeBillingSubscription({ access, configurations, registry, cipher, store, queue }),
      inject: [
        BillingAccess,
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        SALES_STORE,
        JOB_QUEUE,
      ],
    },
    {
      provide: CancelBillingSubscription,
      useFactory: (
        access: BillingAccess,
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        settings: BillingSettingsRepository,
        store: SalesStore,
        queue: JobQueue,
      ) =>
        new CancelBillingSubscription({
          access,
          configurations,
          registry,
          cipher,
          settings,
          store,
          queue,
        }),
      inject: [
        BillingAccess,
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        BILLING_SETTINGS_REPOSITORY,
        SALES_STORE,
        JOB_QUEUE,
      ],
    },
    {
      provide: GetCheckout,
      useFactory: (access: BillingAccess, store: SalesStore) => new GetCheckout(access, store),
      inject: [BillingAccess, SALES_STORE],
    },
    {
      provide: ConfigureBillingProvider,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
      ) => new ConfigureBillingProvider(configurations, registry, cipher),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY, BILLING_PROVIDERS_REGISTRY, SECRET_CIPHER],
    },
    {
      provide: DisconnectBillingProvider,
      useFactory: (configurations: ProviderConfigurationRepository) =>
        new DisconnectBillingProvider(configurations),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY],
    },
    {
      provide: ListProviderConfigurations,
      useFactory: (configurations: ProviderConfigurationRepository) =>
        new ListProviderConfigurations(configurations),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY],
    },
    {
      provide: RetireProviderConfiguration,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
      ) => new RetireProviderConfiguration(configurations, registry, cipher),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY, BILLING_PROVIDERS_REGISTRY, SECRET_CIPHER],
    },
    {
      provide: GetBillingProvider,
      useFactory: (configurations: ProviderConfigurationRepository) =>
        new GetBillingProvider(configurations),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY],
    },
    {
      provide: GetBillingSettings,
      useFactory: (settings: BillingSettingsRepository) => new GetBillingSettings(settings),
      inject: [BILLING_SETTINGS_REPOSITORY],
    },
    {
      provide: UpdateBillingSettings,
      useFactory: (settings: BillingSettingsRepository) => new UpdateBillingSettings(settings),
      inject: [BILLING_SETTINGS_REPOSITORY],
    },
    {
      provide: PutPriceMapping,
      useFactory: (
        access: ProviderAccess,
        mappings: PriceMappingRepository,
        catalogPrices: CatalogPrices,
      ) => new PutPriceMapping(access, mappings, catalogPrices),
      inject: [ProviderAccess, PRICE_MAPPING_REPOSITORY, BILLING_CATALOG_PRICES],
    },
    {
      provide: PublishCatalogPrices,
      useFactory: (
        access: ProviderAccess,
        mappings: PriceMappingRepository,
        products: ProviderProductRepository,
        taxCodes: ProductTaxCodeRepository,
        catalog: CatalogPublications,
      ) => new PublishCatalogPrices({ access, mappings, products, taxCodes, catalog }),
      inject: [
        ProviderAccess,
        PRICE_MAPPING_REPOSITORY,
        PROVIDER_PRODUCT_REPOSITORY,
        PRODUCT_TAX_CODE_REPOSITORY,
        BILLING_CATALOG_PUBLICATIONS,
      ],
    },
    {
      provide: ListProviderCatalog,
      useFactory: (
        access: ProviderAccess,
        mappings: PriceMappingRepository,
        imported: ImportedProductRepository,
        products: ProviderProductRepository,
        catalog: CatalogDrafts,
        publications: CatalogPublications,
      ) => new ListProviderCatalog({ access, mappings, imported, products, catalog, publications }),
      inject: [
        ProviderAccess,
        PRICE_MAPPING_REPOSITORY,
        IMPORTED_PRODUCT_REPOSITORY,
        PROVIDER_PRODUCT_REPOSITORY,
        BILLING_CATALOG_DRAFTS,
        BILLING_CATALOG_PUBLICATIONS,
      ],
    },
    {
      provide: ImportProviderCatalog,
      useFactory: (
        access: ProviderAccess,
        mappings: PriceMappingRepository,
        imported: ImportedProductRepository,
        products: ProviderProductRepository,
        taxCodes: ProductTaxCodeRepository,
        catalog: CatalogDrafts,
        catalogPrices: CatalogPrices,
        publications: CatalogPublications,
      ) =>
        new ImportProviderCatalog({
          access,
          mappings,
          imported,
          products,
          taxCodes,
          catalog,
          catalogPrices,
          publications,
        }),
      inject: [
        ProviderAccess,
        PRICE_MAPPING_REPOSITORY,
        IMPORTED_PRODUCT_REPOSITORY,
        PROVIDER_PRODUCT_REPOSITORY,
        PRODUCT_TAX_CODE_REPOSITORY,
        BILLING_CATALOG_DRAFTS,
        BILLING_CATALOG_PRICES,
        BILLING_CATALOG_PUBLICATIONS,
      ],
    },
    {
      provide: TaxHandlingSettings,
      useFactory: (
        access: ProviderAccess,
        configurations: ProviderConfigurationRepository,
        mappings: PriceMappingRepository,
        products: ProviderProductRepository,
        taxCodes: ProductTaxCodeRepository,
        catalog: CatalogPublications,
      ) =>
        new TaxHandlingSettings({ access, configurations, mappings, products, taxCodes, catalog }),
      inject: [
        ProviderAccess,
        PROVIDER_CONFIGURATION_REPOSITORY,
        PRICE_MAPPING_REPOSITORY,
        PROVIDER_PRODUCT_REPOSITORY,
        PRODUCT_TAX_CODE_REPOSITORY,
        BILLING_CATALOG_PUBLICATIONS,
      ],
    },
    {
      provide: ProductTaxCodes,
      useFactory: (
        access: ProviderAccess,
        taxCodes: ProductTaxCodeRepository,
        products: ProviderProductRepository,
        catalog: CatalogProducts,
        queue: JobQueue,
      ) => new ProductTaxCodes({ access, taxCodes, products, catalog, queue }),
      inject: [
        ProviderAccess,
        PRODUCT_TAX_CODE_REPOSITORY,
        PROVIDER_PRODUCT_REPOSITORY,
        BILLING_CATALOG_PRODUCTS,
        JOB_QUEUE,
      ],
    },
    {
      provide: RequestProviderProductSync,
      useFactory: (products: ProviderProductRepository, queue: JobQueue) =>
        new RequestProviderProductSync(products, queue),
      inject: [PROVIDER_PRODUCT_REPOSITORY, JOB_QUEUE],
    },
    {
      provide: DeletePriceMapping,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        mappings: PriceMappingRepository,
      ) => new DeletePriceMapping(configurations, mappings),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY, PRICE_MAPPING_REPOSITORY],
    },
    {
      provide: Discounts,
      useFactory: (discounts: DiscountRepository, products: CatalogProducts) =>
        new Discounts(discounts, products),
      inject: [DISCOUNT_REPOSITORY, BILLING_CATALOG_PRODUCTS],
    },
    {
      provide: CheckoutLinks,
      useFactory: (
        links: CheckoutLinkRepository,
        discounts: DiscountRepository,
        offers: CatalogOffers,
        settings: BillingSettingsRepository,
      ) => new CheckoutLinks({ links, discounts, offers, settings }),
      inject: [
        CHECKOUT_LINK_REPOSITORY,
        DISCOUNT_REPOSITORY,
        BILLING_CATALOG_OFFERS,
        BILLING_SETTINGS_REPOSITORY,
      ],
    },
    {
      provide: ResolveCheckoutLink,
      useFactory: (
        links: CheckoutLinkRepository,
        discounts: DiscountRepository,
        offers: CatalogOffers,
      ) => new ResolveCheckoutLink({ links, discounts, offers }),
      inject: [CHECKOUT_LINK_REPOSITORY, DISCOUNT_REPOSITORY, BILLING_CATALOG_OFFERS],
    },
    {
      provide: ListPriceMappings,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        mappings: PriceMappingRepository,
      ) => new ListPriceMappings(configurations, mappings),
      inject: [PROVIDER_CONFIGURATION_REPOSITORY, PRICE_MAPPING_REPOSITORY],
    },
    {
      provide: ListWebhookEvents,
      useFactory: (events: WebhookEventRepository) => new ListWebhookEvents(events),
      inject: [WEBHOOK_EVENT_REPOSITORY],
    },
    {
      provide: RetryWebhookEvent,
      useFactory: (events: WebhookEventRepository, queue: JobQueue) =>
        new RetryWebhookEvent({ events, queue }),
      inject: [WEBHOOK_EVENT_REPOSITORY, JOB_QUEUE],
    },
    {
      provide: ReceiveWebhook,
      useFactory: (
        configurations: ProviderConfigurationRepository,
        registry: BillingProvidersRegistry,
        cipher: SecretCipher,
        events: WebhookEventRepository,
        queue: JobQueue,
      ) =>
        new ReceiveWebhook({
          configurations,
          registry,
          cipher,
          events,
          queue,
          inApplication: (applicationId, work) => runInApplication(applicationId, work),
        }),
      inject: [
        PROVIDER_CONFIGURATION_REPOSITORY,
        BILLING_PROVIDERS_REGISTRY,
        SECRET_CIPHER,
        WEBHOOK_EVENT_REPOSITORY,
        JOB_QUEUE,
      ],
    },
    {
      provide: ListPastDueSubscriptions,
      useFactory: (store: SalesStore) => new ListPastDueSubscriptions(store),
      inject: [SALES_STORE],
    },
    {
      provide: ListSubscriptionProviders,
      useFactory: (store: SalesStore, configurations: ProviderConfigurationRepository) =>
        new ListSubscriptionProviders(store, configurations),
      inject: [SALES_STORE, PROVIDER_CONFIGURATION_REPOSITORY],
    },
    {
      provide: ListSubscriptionDiscounts,
      useFactory: (store: SalesStore, prices: CatalogPrices) =>
        new ListSubscriptionDiscounts(store, prices),
      inject: [SALES_STORE, BILLING_CATALOG_PRICES],
    },
    {
      provide: ListSalesCheckouts,
      useFactory: (store: SalesStore, customers: CustomerDirectory) =>
        new ListSalesCheckouts(store, customers),
      inject: [SALES_STORE, BILLING_CUSTOMER_DIRECTORY],
    },
    {
      provide: REVENUE_READER,
      useFactory: (db: Database) => new PostgresRevenueReader(db),
      inject: [DATABASE],
    },
    {
      provide: GetAnalytics,
      useFactory: (reader: RevenueReader, products: CatalogProducts) =>
        new GetAnalytics(reader, products),
      inject: [REVENUE_READER, BILLING_CATALOG_PRODUCTS],
    },
    {
      provide: ListOrganizationMrr,
      useFactory: (reader: RevenueReader) => new ListOrganizationMrr(reader),
      inject: [REVENUE_READER],
    },
  ],
  exports: [
    ListPastDueSubscriptions,
    ListOrganizationMrr,
    ListSubscriptionProviders,
    ListSubscriptionDiscounts,
    RequestProviderProductSync,
  ],
})
export class BillingModule {}
