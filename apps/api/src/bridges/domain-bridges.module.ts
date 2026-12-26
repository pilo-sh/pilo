import { Global, Module } from '@nestjs/common';
import { APPLICATION_DATA_PURGER, APPLICATION_ROLE_SEEDER } from '@pilo/admins';
import { CATALOG_EVENT_WRITER } from '@pilo/catalog';
import { PostgresWebhookOutbox } from '@pilo/webhooks';
import { API_KEY_DATA_SCOPES, ApiKeysModule, GetApiKey } from '@pilo/api-keys';
import { DataModule, FindUsableCollections } from '@pilo/data';
import { DATABASE, type Database } from '@pilo/database';
import {
  BILLING_CATALOG_PRICES,
  BILLING_CATALOG_OFFERS,
  BILLING_CATALOG_PRODUCTS,
  BILLING_CATALOG_PUBLICATIONS,
  BILLING_CATALOG_DRAFTS,
  BILLING_EVENT_WRITER,
  BILLING_CATALOG_SALES,
  BILLING_CUSTOMER_DIRECTORY,
  BILLING_ORGANIZATION_DIRECTORY,
  BILLING_PERSON_RESOLVER,
  ListOrganizationMrr,
  ListPastDueSubscriptions,
  ListSubscriptionDiscounts,
  ListSubscriptionProviders,
  RequestProviderProductSync,
} from '@pilo/billing';
import {
  CATALOG_CUSTOMER_DIRECTORY,
  CATALOG_ORGANIZATION_DIRECTORY,
  CATALOG_PAYMENT_HEALTH,
  CATALOG_PRODUCT_CHANGES,
  CATALOG_SUBSCRIPTION_DISCOUNTS,
  CATALOG_SUBSCRIPTION_PROVIDERS,
  DescribeCustomersCommerce,
  CATALOG_PERSON_RESOLVER,
  FindPrice,
  DescribeOffer,
  DescribePublication,
  DraftProducts,
  FindProducts,
  ListOrganizationAllocations,
  PrepareBillingChange,
  PrepareBillingSale,
} from '@pilo/catalog';
import { CONTACT_TEAM_NOTIFIER } from '@pilo/contact';
import {
  EARLY_ACCESS_GRANTER,
  EARLY_ACCESS_INVITATION_NOTIFIER,
  GetEarlyAccessStatus,
  IsEarlyAccessInvited,
} from '@pilo/early-access';
import {
  ACCOUNT_REFERENCES,
  APPLICATION_NAMING,
  ChangeAccountAccess,
  FindAccount,
  GetAccounts,
  GetCurrentSession,
  IDENTITY_EMAIL_NOTIFIER,
  IDENTITY_EVENT_WRITER,
  SIGN_UP_INVITATIONS,
} from '@pilo/identity';
import { GetEmailSettings, NotificationsModule, QueueEmail } from '@pilo/notifications';
import {
  ACCESS_GRANTER,
  ACCOUNT_DIRECTORY,
  GetOrganizationMembers,
  GetOrganizationMembership,
  ListOrganizations,
  ListRoles,
  ORGANIZATION_COMMERCE_DIRECTORY,
  ORGANIZATION_NOTIFIER,
  PERSON_RESOLVER,
  PostgresBuiltInRoleSeeder,
  ORGANIZATION_EVENT_WRITER,
  PostgresOrganizationActivityRecorder,
  PROJECT_ROLE_MEMBERS,
  ReleaseAccount,
} from '@pilo/organizations';
import {
  CountProjectMembersByRole,
  ORGANIZATION_DIRECTORY,
  PROJECT_ACCESS_GRANTER,
  PROJECT_ACCOUNT_DIRECTORY,
  PROJECT_EVENT_WRITER,
  PROJECT_NOTIFIER,
  PROJECT_PERSON_RESOLVER,
  ReleaseAccountPins,
} from '@pilo/projects';
import {
  ALLOCATION_SOURCE,
  USAGE_CREDENTIAL_DIRECTORY,
  USAGE_EVENT_WRITER,
  USAGE_ORGANIZATION_DIRECTORY,
  USAGE_PERSON_RESOLVER,
} from '@pilo/usage';
import { ApiKeysCredentialDirectory } from './api-keys-credential-directory.js';
import { DatabaseApplicationData } from './database-application-data.js';
import { DataScopeDirectory } from './data-scope-directory.js';
import { DomainsAccountReferences } from './domains-account-references.js';
import { CatalogAllocationSource } from './catalog-allocation-source.js';
import { CatalogBillingPrices } from './catalog-billing-prices.js';
import { CatalogBillingOffers } from './catalog-billing-offers.js';
import { CatalogBillingProducts } from './catalog-billing-products.js';
import { CatalogBillingPublications } from './catalog-billing-publications.js';
import { CatalogBillingDrafts } from './catalog-billing-drafts.js';
import { BillingProductChanges } from './billing-product-changes.js';
import { CatalogBillingSales } from './catalog-billing-sales.js';
import { EarlyAccessSignUpInvitations } from './early-access-sign-up-invitations.js';
import { EmailContactTeamNotifier } from './email-contact-team-notifier.js';
import { EmailEarlyAccessNotifier } from './email-early-access-notifier.js';
import { EmailIdentityNotifier } from './email-identity-notifier.js';
import { EmailOrganizationNotifier } from './email-organization-notifier.js';
import { EmailProjectNotifier } from './email-project-notifier.js';
import { EmailSenderApplicationNaming } from './email-sender-application-naming.js';
import { IdentityAccessGranter } from './identity-access-granter.js';
import { IdentityEarlyAccessGranter } from './identity-early-access-granter.js';
import { IdentityAccountDirectory } from './identity-account-directory.js';
import { IdentityPersonResolver } from './identity-person-resolver.js';
import { OrganizationsDirectory } from './organizations-directory.js';
import { OrganizationsCustomerDirectory } from './organizations-customer-directory.js';
import { BillingPaymentHealth } from './billing-payment-health.js';
import { BillingSubscriptionDiscounts } from './billing-subscription-discounts.js';
import { BillingSubscriptionProviders } from './billing-subscription-providers.js';
import { CommerceOrganizationDirectory } from './commerce-organization-directory.js';
import { OrganizationsMembershipDirectory } from './organizations-membership-directory.js';
import { ProjectsRoleMembers } from './projects-role-members.js';
import { ProjectActivityEvents } from './project-activity-events.js';
import { OrganizationsApplicationRoles } from './organizations-application-roles.js';
import { UsageActivityEvents } from './usage-activity-events.js';
import { OrganizationsWebhookEvents } from './organizations-webhook-events.js';
import { WebhooksDomainEvents } from './webhooks-domain-events.js';
import { IdentityWebhookEvents } from './identity-webhook-events.js';

// Cross-domain ports (docs/ARCHITECTURE.md → Dependency rules): a domain declares a port, the
// composition root implements it with another domain's public API. Domains never import
// each other.
@Global()
@Module({
  imports: [NotificationsModule, ApiKeysModule, DataModule],
  providers: [
    {
      provide: WebhooksDomainEvents,
      useFactory: () =>
        new WebhooksDomainEvents(
          new PostgresWebhookOutbox(),
          new PostgresOrganizationActivityRecorder(),
        ),
    },
    { provide: CATALOG_EVENT_WRITER, useExisting: WebhooksDomainEvents },
    {
      provide: PROJECT_EVENT_WRITER,
      useFactory: () => new ProjectActivityEvents(new PostgresOrganizationActivityRecorder()),
    },
    {
      provide: USAGE_EVENT_WRITER,
      useFactory: () => new UsageActivityEvents(new PostgresOrganizationActivityRecorder()),
    },
    { provide: BILLING_EVENT_WRITER, useExisting: WebhooksDomainEvents },
    {
      provide: ORGANIZATION_EVENT_WRITER,
      useFactory: () => new OrganizationsWebhookEvents(new PostgresWebhookOutbox()),
    },
    {
      provide: IDENTITY_EVENT_WRITER,
      useFactory: () => new IdentityWebhookEvents(new PostgresWebhookOutbox()),
    },
    {
      provide: APPLICATION_ROLE_SEEDER,
      useFactory: () => new OrganizationsApplicationRoles(new PostgresBuiltInRoleSeeder()),
    },
    { provide: APPLICATION_DATA_PURGER, useFactory: () => new DatabaseApplicationData() },
    {
      provide: API_KEY_DATA_SCOPES,
      useFactory: (usableCollections: FindUsableCollections) =>
        new DataScopeDirectory(usableCollections),
      inject: [FindUsableCollections],
    },
    {
      provide: CONTACT_TEAM_NOTIFIER,
      useFactory: (queueEmail: QueueEmail) => new EmailContactTeamNotifier(queueEmail),
      inject: [QueueEmail],
    },
    {
      provide: IDENTITY_EMAIL_NOTIFIER,
      useFactory: (queueEmail: QueueEmail) => new EmailIdentityNotifier(queueEmail),
      inject: [QueueEmail],
    },
    {
      provide: APPLICATION_NAMING,
      useFactory: (emailSettings: GetEmailSettings, db: Database) =>
        new EmailSenderApplicationNaming(emailSettings, db),
      inject: [GetEmailSettings, DATABASE],
    },
    {
      provide: PERSON_RESOLVER,
      useFactory: (currentSession: GetCurrentSession) => new IdentityPersonResolver(currentSession),
      inject: [GetCurrentSession],
    },
    {
      provide: ACCOUNT_DIRECTORY,
      useFactory: (getAccounts: GetAccounts, findAccount: FindAccount) =>
        new IdentityAccountDirectory(getAccounts, findAccount),
      inject: [GetAccounts, FindAccount],
    },
    {
      provide: ACCOUNT_REFERENCES,
      useFactory: (releaseAccount: ReleaseAccount, releaseAccountPins: ReleaseAccountPins) =>
        new DomainsAccountReferences(releaseAccount, releaseAccountPins),
      inject: [ReleaseAccount, ReleaseAccountPins],
    },
    {
      provide: EARLY_ACCESS_GRANTER,
      useFactory: (findAccount: FindAccount, changeAccess: ChangeAccountAccess) =>
        new IdentityEarlyAccessGranter(findAccount, changeAccess),
      inject: [FindAccount, ChangeAccountAccess],
    },
    {
      provide: EARLY_ACCESS_INVITATION_NOTIFIER,
      useFactory: (queueEmail: QueueEmail) => new EmailEarlyAccessNotifier(queueEmail),
      inject: [QueueEmail],
    },
    {
      provide: SIGN_UP_INVITATIONS,
      useFactory: (invited: IsEarlyAccessInvited, statuses: GetEarlyAccessStatus) =>
        new EarlyAccessSignUpInvitations(invited, statuses),
      inject: [IsEarlyAccessInvited, GetEarlyAccessStatus],
    },
    {
      provide: ACCESS_GRANTER,
      useFactory: (changeAccess: ChangeAccountAccess) => new IdentityAccessGranter(changeAccess),
      inject: [ChangeAccountAccess],
    },
    {
      provide: ORGANIZATION_NOTIFIER,
      useFactory: (queueEmail: QueueEmail) => new EmailOrganizationNotifier(queueEmail),
      inject: [QueueEmail],
    },
    {
      provide: PROJECT_ROLE_MEMBERS,
      useFactory: (countMembers: CountProjectMembersByRole) =>
        new ProjectsRoleMembers(countMembers),
      inject: [CountProjectMembersByRole],
    },
    {
      provide: PROJECT_PERSON_RESOLVER,
      useFactory: (currentSession: GetCurrentSession) => new IdentityPersonResolver(currentSession),
      inject: [GetCurrentSession],
    },
    {
      provide: PROJECT_ACCOUNT_DIRECTORY,
      useFactory: (getAccounts: GetAccounts, findAccount: FindAccount) =>
        new IdentityAccountDirectory(getAccounts, findAccount),
      inject: [GetAccounts, FindAccount],
    },
    {
      provide: ORGANIZATION_DIRECTORY,
      useFactory: (
        getMembership: GetOrganizationMembership,
        getMembers: GetOrganizationMembers,
        listRoles: ListRoles,
      ) => new OrganizationsDirectory(getMembership, getMembers, listRoles),
      inject: [GetOrganizationMembership, GetOrganizationMembers, ListRoles],
    },
    {
      provide: PROJECT_ACCESS_GRANTER,
      useFactory: (changeAccess: ChangeAccountAccess) => new IdentityAccessGranter(changeAccess),
      inject: [ChangeAccountAccess],
    },
    {
      provide: PROJECT_NOTIFIER,
      useFactory: (queueEmail: QueueEmail) => new EmailProjectNotifier(queueEmail),
      inject: [QueueEmail],
    },
    {
      provide: CATALOG_PERSON_RESOLVER,
      useFactory: (currentSession: GetCurrentSession) => new IdentityPersonResolver(currentSession),
      inject: [GetCurrentSession],
    },
    {
      provide: CATALOG_ORGANIZATION_DIRECTORY,
      useFactory: (getMembership: GetOrganizationMembership) =>
        new OrganizationsMembershipDirectory(getMembership),
      inject: [GetOrganizationMembership],
    },
    {
      provide: CATALOG_CUSTOMER_DIRECTORY,
      useFactory: (organizations: ListOrganizations) =>
        new OrganizationsCustomerDirectory(organizations),
      inject: [ListOrganizations],
    },
    {
      provide: BILLING_CUSTOMER_DIRECTORY,
      useExisting: CATALOG_CUSTOMER_DIRECTORY,
    },
    {
      provide: CATALOG_PAYMENT_HEALTH,
      useFactory: (listPastDue: ListPastDueSubscriptions) => new BillingPaymentHealth(listPastDue),
      inject: [ListPastDueSubscriptions],
    },
    {
      provide: CATALOG_SUBSCRIPTION_PROVIDERS,
      useFactory: (listProviders: ListSubscriptionProviders) =>
        new BillingSubscriptionProviders(listProviders),
      inject: [ListSubscriptionProviders],
    },
    {
      provide: CATALOG_SUBSCRIPTION_DISCOUNTS,
      useFactory: (listDiscounts: ListSubscriptionDiscounts) =>
        new BillingSubscriptionDiscounts(listDiscounts),
      inject: [ListSubscriptionDiscounts],
    },
    {
      provide: ORGANIZATION_COMMERCE_DIRECTORY,
      useFactory: (customers: DescribeCustomersCommerce, mrr: ListOrganizationMrr) =>
        new CommerceOrganizationDirectory(customers, mrr),
      inject: [DescribeCustomersCommerce, ListOrganizationMrr],
    },
    {
      provide: USAGE_PERSON_RESOLVER,
      useFactory: (currentSession: GetCurrentSession) => new IdentityPersonResolver(currentSession),
      inject: [GetCurrentSession],
    },
    {
      provide: USAGE_ORGANIZATION_DIRECTORY,
      useFactory: (getMembership: GetOrganizationMembership) =>
        new OrganizationsMembershipDirectory(getMembership),
      inject: [GetOrganizationMembership],
    },
    {
      provide: ALLOCATION_SOURCE,
      useFactory: (listAllocations: ListOrganizationAllocations) =>
        new CatalogAllocationSource(listAllocations),
      inject: [ListOrganizationAllocations],
    },
    {
      provide: USAGE_CREDENTIAL_DIRECTORY,
      useFactory: (getApiKey: GetApiKey) => new ApiKeysCredentialDirectory(getApiKey),
      inject: [GetApiKey],
    },
    {
      provide: BILLING_CATALOG_PRICES,
      useFactory: (findPrice: FindPrice) => new CatalogBillingPrices(findPrice),
      inject: [FindPrice],
    },
    {
      provide: BILLING_CATALOG_OFFERS,
      useFactory: (describeOffer: DescribeOffer) => new CatalogBillingOffers(describeOffer),
      inject: [DescribeOffer],
    },
    {
      provide: BILLING_CATALOG_PRODUCTS,
      useFactory: (findProducts: FindProducts) => new CatalogBillingProducts(findProducts),
      inject: [FindProducts],
    },
    {
      provide: BILLING_CATALOG_PUBLICATIONS,
      useFactory: (describe: DescribePublication) => new CatalogBillingPublications(describe),
      inject: [DescribePublication],
    },
    {
      provide: BILLING_CATALOG_DRAFTS,
      useFactory: (drafts: DraftProducts) => new CatalogBillingDrafts(drafts),
      inject: [DraftProducts],
    },
    {
      provide: CATALOG_PRODUCT_CHANGES,
      useFactory: (requestSync: RequestProviderProductSync) =>
        new BillingProductChanges(requestSync),
      inject: [RequestProviderProductSync],
    },
    {
      provide: BILLING_CATALOG_SALES,
      useFactory: (prepareSale: PrepareBillingSale, prepareChange: PrepareBillingChange) =>
        new CatalogBillingSales(prepareSale, prepareChange),
      inject: [PrepareBillingSale, PrepareBillingChange],
    },
    {
      provide: BILLING_PERSON_RESOLVER,
      useFactory: (currentSession: GetCurrentSession) => new IdentityPersonResolver(currentSession),
      inject: [GetCurrentSession],
    },
    {
      provide: BILLING_ORGANIZATION_DIRECTORY,
      useFactory: (getMembership: GetOrganizationMembership) =>
        new OrganizationsMembershipDirectory(getMembership),
      inject: [GetOrganizationMembership],
    },
  ],
  exports: [
    APPLICATION_ROLE_SEEDER,
    APPLICATION_DATA_PURGER,
    PROJECT_EVENT_WRITER,
    USAGE_EVENT_WRITER,
    CATALOG_EVENT_WRITER,
    BILLING_EVENT_WRITER,
    ORGANIZATION_EVENT_WRITER,
    IDENTITY_EVENT_WRITER,
    API_KEY_DATA_SCOPES,
    CONTACT_TEAM_NOTIFIER,
    ACCOUNT_REFERENCES,
    IDENTITY_EMAIL_NOTIFIER,
    APPLICATION_NAMING,
    PERSON_RESOLVER,
    ACCOUNT_DIRECTORY,
    ACCESS_GRANTER,
    EARLY_ACCESS_GRANTER,
    EARLY_ACCESS_INVITATION_NOTIFIER,
    SIGN_UP_INVITATIONS,
    ORGANIZATION_NOTIFIER,
    ORGANIZATION_COMMERCE_DIRECTORY,
    PROJECT_ROLE_MEMBERS,
    PROJECT_PERSON_RESOLVER,
    PROJECT_ACCOUNT_DIRECTORY,
    ORGANIZATION_DIRECTORY,
    PROJECT_ACCESS_GRANTER,
    PROJECT_NOTIFIER,
    CATALOG_PERSON_RESOLVER,
    CATALOG_ORGANIZATION_DIRECTORY,
    CATALOG_CUSTOMER_DIRECTORY,
    CATALOG_PAYMENT_HEALTH,
    CATALOG_PRODUCT_CHANGES,
    CATALOG_SUBSCRIPTION_PROVIDERS,
    CATALOG_SUBSCRIPTION_DISCOUNTS,
    USAGE_PERSON_RESOLVER,
    USAGE_ORGANIZATION_DIRECTORY,
    ALLOCATION_SOURCE,
    USAGE_CREDENTIAL_DIRECTORY,
    BILLING_CATALOG_PRICES,
    BILLING_CATALOG_OFFERS,
    BILLING_CATALOG_PRODUCTS,
    BILLING_CATALOG_PUBLICATIONS,
    BILLING_CATALOG_DRAFTS,
    BILLING_CATALOG_SALES,
    BILLING_PERSON_RESOLVER,
    BILLING_ORGANIZATION_DIRECTORY,
    BILLING_CUSTOMER_DIRECTORY,
  ],
})
export class DomainBridgesModule {}
