import type { Component } from 'vue';

export type ConsoleLocale = 'en' | 'fr';

// What a health check found: unknown until it answered.
export type CheckState = 'unknown' | 'operational' | 'down';

export interface InstanceHealth {
  api: CheckState;
  database: CheckState;
  checkedAt: Date | null;
}

export type AdminRole = 'owner' | 'admin' | 'read-only';

// The signed-in admin, as GET /v1/admin/session answers.
export interface ConsoleSession {
  admin: { id: string; email: string; name: string; role: AdminRole };
  csrfToken: string;
  expiresAt: string;
}

// An admin of the instance, as the API lists them (libs/domains/admins, admins-admin.controller.ts).
export interface InstanceAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  createdAt: string;
  lastSignedInAt: string | null;
}

// A row of the admins table, worded by its page.
export interface AdminRow {
  id: string;
  name: string;
  email: string;
  role: string;
  signedIn: string;
  you: boolean;
}

// How a console call ended: the API's error code and the fields it refused, when it failed.
export type ApiOutcome<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code: string | undefined;
      fields: string[];
      // The SMTP error code of a failed email (EMAIL_DELIVERY_FAILED).
      reason?: string;
      // What a restricted provider key lacks (PROVIDER_CREDENTIALS_INSUFFICIENT).
      permissions?: string[];
      // Seconds to wait before trying again (RATE_LIMITED).
      retryAfter?: number;
    };

// A failed call as a form shows it: the message's key and the fields to mark invalid.
export interface FormFailure {
  key: string;
  fields: string[];
}

// A banner's tone (ConsoleAlert): a failure, or something to do first.
export type AlertTone = 'destructive' | 'warning';

// The console's colour scheme: the system's, or one the admin chose (the account menu).
export type ThemePreference = 'system' | 'light' | 'dark';

// Why a menu item calls for attention: red when something fails, amber when it is to configure.
export type NavAttention = 'failing' | 'configure';

// A page of the console's menu, by its route's action name (CONSOLE_ROUTES). A section's pages
// open under it without an icon; the settings menu's pages have one.
export interface NavItemDefinition {
  id: string;
  route: string;
  icon?: Component;
}

// A titled group of the settings menu.
export interface NavGroupDefinition {
  id: string;
  items: readonly NavItemDefinition[];
}

// An entry of the main menu: a page (`route`), a section whose pages open under it (`items`), or
// the settings, whose menu replaces the main one (`settings`).
export interface NavEntryDefinition {
  id: string;
  icon: Component;
  route?: string;
  items?: readonly NavItemDefinition[];
  settings?: boolean;
}

// Why an entry calls for attention, and the words read out for it.
export interface NavAlert {
  tone: NavAttention;
  label: string;
}

// The menu as the signed-in admin sees it: words resolved, pages their role may not open removed.
export interface NavItem {
  id: string;
  label: string;
  to: string;
  icon?: Component;
  attention?: NavAlert;
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

// An entry of the main menu with the pages it holds: a section's open under it, the settings'
// in their own menu. It carries the most severe alert of those pages.
export interface NavEntry {
  id: string;
  label: string;
  icon: Component;
  to: string;
  pages: NavItem[];
  section: boolean;
  settings: boolean;
  attention?: NavAlert;
}

// One step of the top bar's breadcrumb, after the section's name.
export interface Crumb {
  label: string;
  to?: string;
}

// What the overview reads from the admin API, one source per read; a source the admin's role
// cannot read, or that failed, is absent, and so are the blocks and steps built on it.
export interface OverviewSources {
  email?: { configured: boolean };
  identity?: { passwordResetUrlTemplate: string | null };
  offers?: { active: boolean }[];
  groups?: unknown[];
  markets?: { active: boolean }[];
  meters?: { active: boolean }[];
  apiKeys?: { revokedAt: string | null; expiresAt: string | null }[];
  provider?: {
    configured: boolean;
    provider: string | null;
    mode: 'PAYMENT_PROCESSOR' | 'MERCHANT_OF_RECORD' | null;
  };
  billing?: {
    successUrlTemplate: string | null;
    cancelUrlTemplate: string | null;
    portalReturnUrlTemplate: string | null;
  };
  failedWebhooks?: unknown[];
  organizations?: { invitationUrlTemplate: string | null };
  projects?: { invitationUrlTemplate: string | null };
}

// A step of a new instance's checklist, and the console page doing it.
export type ReadyStepId = 'emails' | 'signIn' | 'offer' | 'payments' | 'apiKey';
export interface ReadyStep {
  id: ReadyStepId;
  done: boolean;
  optional: boolean;
  action: string;
}

// What fails (red) or stays to configure (amber) on a running instance.
export type AttentionId = 'webhooks' | 'emails' | 'passwordReset';
export interface AttentionItem {
  id: AttentionId;
  tone: NavAttention;
  count?: number;
  action: string;
}

// An item of a running instance's setup, and where the console sets it.
export type SetupItemId =
  | 'emails'
  | 'passwordReset'
  | 'payments'
  | 'checkoutPages'
  | 'portalPage'
  | 'organizationInvitation'
  | 'projectInvitation'
  | 'firstOffer';
export type SetupPlace = 'emails' | 'signIn' | 'payments' | 'organizations' | 'offers';
export interface SetupItem {
  id: SetupItemId;
  done: boolean;
  place: SetupPlace;
}

// A figure of the catalog or the keys: how many there are, and how many are active.
export type OverviewCountId = 'offers' | 'groups' | 'markets' | 'meters' | 'apiKeys';
export interface OverviewCount {
  id: OverviewCountId;
  total: number;
  active?: number;
}

// A row of the instance status card.
export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export interface StatusRow {
  id: string;
  name: string;
  description: string;
  tone: StatusTone;
  label: string;
}

// What a page tells the session middleware (middleware/session.global.ts): the console route it
// is, checked against the admin's role, and where a role that may not use it goes instead.
declare module '#app' {
  interface PageMeta {
    consoleRoute?: string;
    deniedRedirect?: string;
  }
}

// An API key of the instance, as the API lists it (libs/domains/api-keys, api-keys.schemas.ts):
// its secret is never listed, only its visible beginning.
export interface InstanceApiKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

// The key just created: the only answer that carries its secret.
export interface CreatedApiKey extends InstanceApiKey {
  secret: string;
}

// Whether the API still accepts a key.
export type ApiKeyState = 'active' | 'expired' | 'revoked';

// The runtime scopes a new key may hold, by area (apps/api, RUNTIME_AREAS).
export type ApiKeyScopeArea = 'signIn' | 'users' | 'projects' | 'billing' | 'usage';
export interface ApiKeyScopeGroup {
  id: ApiKeyScopeArea;
  scopes: readonly string[];
}

// When a new key expires: never, after a number of days, or on a date the admin chooses.
export type ApiKeyExpiry = 'never' | '30' | '90' | '365' | 'date';

// A row of the API keys table, worded by its list.
export interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  more: number;
  lastUsed: string | undefined;
  state: ApiKeyState;
  since: string | undefined;
}

// The instance's SMTP settings, as GET /v1/admin/email/settings answers (libs/domains/notifications,
// email-admin.controller.ts): every field is null until configured; the password is never read.
export interface InstanceEmailSettings {
  configured: boolean;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecure: boolean | null;
  smtpUsername: string | null;
  smtpPasswordSet: boolean;
  fromAddress: string | null;
  fromName: string | null;
  defaultLocale: string | null;
  updatedAt: string | null;
}

// PUT /v1/admin/email/settings: the password is omitted to keep the stored one, null to remove it.
export interface EmailSettingsInput {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string | null;
  smtpPassword?: string | null;
  fromAddress: string;
  fromName: string | null;
  defaultLocale: string;
}

// How the SMTP connection is encrypted: STARTTLS when offered (smtpSecure false), or TLS from the start.
export type SmtpEncryption = 'starttls' | 'tls';

// A tab of a page: its label's key and the route it opens.
export interface PageTab {
  id: string;
  route: string;
}
// A count shown next to a tab's name (failed events, for instance), by tab id.
export type TabCounts = Readonly<Record<string, number | undefined>>;

// An email template as the API answers it (libs/domains/notifications, email-admin.controller.ts):
// the instance's override, or the built-in text, with the placeholders its type accepts.
export interface EmailTemplate {
  type: string;
  locale: string;
  subject: string;
  text: string;
  html: string;
  customized: boolean;
  updatedAt: string | null;
  variables: string[];
}

// The words a template is made of: PUT /v1/admin/email/templates/:type/:locale.
export type EmailTemplateContent = Pick<EmailTemplate, 'subject' | 'text' | 'html'>;

// The emails of one area, in the design's order.
export interface EmailTemplateGroup {
  id: string;
  types: string[];
}

// A row of the templates list: its email, and per language whether it is customized, built-in or
// missing (undefined).
export interface EmailTemplateRow {
  type: string;
  to: string | null;
  locales: { locale: string; customized: boolean | undefined }[];
}

// The editor's views of a template: its HTML, its plain text, and the HTML drawn with samples.
export type EmailTemplateView = 'html' | 'text' | 'preview';

// The access a new account gets: at once, or after an admin lets it in.
export type SignUpAccess = 'GRANTED' | 'WAITLIST';

// The instance's sign-in settings, as GET /v1/admin/identity/settings answers (libs/domains/identity,
// identity-admin.controller.ts). No reset page: « Forgot password » is off.
export interface IdentitySettings {
  signUpAccess: SignUpAccess;
  passwordResetUrlTemplate: string | null;
  updatedAt: string | null;
}

// The services a sign-in provider is: a built-in one (its id is its type) or an OIDC one.
export type OAuthProviderType =
  | 'google'
  | 'github'
  | 'microsoft'
  | 'apple'
  | 'gitlab'
  | 'linkedin'
  | 'discord'
  | 'slack'
  | 'oidc';

// A sign-in provider of the instance, as GET /v1/admin/identity/oauth-providers answers: its
// secrets are never read, only whether they are stored.
export interface OAuthProvider {
  provider: string;
  type: OAuthProviderType;
  displayName: string;
  clientId: string;
  clientSecretSet: boolean;
  privateKeySet: boolean;
  redirectUri: string;
  enabled: boolean;
  options: {
    tenantId?: string;
    issuer?: string;
    discoveryUrl?: string;
    scopes?: string[];
    teamId?: string;
    keyId?: string;
  };
  updatedAt: string;
}

// A built-in sign-in service: its id is its type, and the instance has it once.
export type BuiltInProviderType = Exclude<OAuthProviderType, 'oidc'>;

// The fields a provider's sheet may show, beyond the client id, the address it returns to, the
// button label and whether it is offered.
export type OAuthProviderField =
  | 'id'
  | 'clientSecret'
  | 'tenantId'
  | 'issuer'
  | 'teamId'
  | 'keyId'
  | 'privateKey'
  | 'discoveryUrl'
  | 'scopes';

// A provider's sheet, the same for every service: the fields its service does not use stay
// empty. Secrets start empty: typed, they replace the stored one.
export interface OAuthProviderForm {
  id: string;
  displayName: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  enabled: boolean;
  tenantId: string;
  issuer: string;
  teamId: string;
  keyId: string;
  privateKey: string;
  discoveryUrl: string;
  scopes: string[];
}

// The body of PUT /v1/admin/identity/oauth-providers/:provider: only the fields of its type (the
// API refuses the others).
export interface OAuthProviderInput {
  type: OAuthProviderType;
  displayName?: string;
  clientId: string;
  redirectUri: string;
  enabled: boolean;
  clientSecret?: string;
  tenantId?: string;
  issuer?: string;
  teamId?: string;
  keyId?: string;
  privateKey?: string;
  discoveryUrl?: string;
  scopes?: string[];
}

// The instance's active payment provider connection, as GET /v1/admin/billing/provider answers:
// its secrets are never read.
export interface BillingProvider {
  configured: boolean;
  id: string | null;
  key: string | null;
  webhookPath: string | null;
  provider: string | null;
  mode: 'PAYMENT_PROCESSOR' | 'MERCHANT_OF_RECORD' | null;
  externalAccountId: string | null;
  accountName: string | null;
  livemode: boolean | null;
  // CREATED: the instance registered the webhook endpoint itself. MANUAL: the admin gave its
  // signing secret.
  webhookSource: 'CREATED' | 'MANUAL' | null;
}

// The body of PUT /v1/admin/billing/provider (ADR-016): one key, and either the public base URL
// the instance registers its webhook endpoint under, or the signing secret of one made by hand.
// The API names the connection itself.
export type BillingProviderInput = { provider: string; apiSecret: string } & (
  | { publicBaseUrl: string }
  | { webhookSecret: string }
);

export type PaymentPermissionAccess = 'read' | 'write';

// One provider configuration, as GET /v1/admin/billing/provider-configurations lists it: the
// active one, disconnected ones still serving their customers, and retired ones.
export interface PaymentConnection {
  id: string;
  key: string;
  status: 'ACTIVE' | 'DISCONNECTED' | 'RETIRED';
  webhookPath: string;
  provider: string;
  externalAccountId: string;
  accountName: string | null;
  livemode: boolean;
  webhookSource: 'CREATED' | 'MANUAL';
  // The relations still using it: it retires at zero.
  usage: { subscriptions: number; checkouts: number };
  createdAt: string;
  deactivatedAt: string | null;
  retiredAt: string | null;
}

// A retirement's answer: whether the endpoint the instance created is left at the provider,
// because the key was already revoked there.
export interface RetiredPaymentConnection extends PaymentConnection {
  webhookEndpointLeft: boolean;
}

// A catalog price, as the admin catalog answers it (libs/domains/catalog, catalog.schemas.ts):
// amounts in minor units, no market for the default price.
export type PriceType = 'recurring' | 'one_time';
export type PriceInterval = 'month' | 'year';
export interface CatalogPrice {
  id: string;
  market: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
  active: boolean;
  createdAt?: string;
}

// What the prices tab reads of an offer and a market.
export interface CatalogOfferSummary {
  key: string;
  name: string;
  active: boolean;
  prices: CatalogPrice[];
}
export interface CatalogMarketSummary {
  key: string;
  name: string;
  countries?: string[];
  currency?: string;
  active?: boolean;
}

// A catalog price linked to the provider's price, as GET /v1/admin/billing/prices answers.
export interface PriceMapping {
  catalogPriceId: string;
  providerConfigurationId: string;
  externalPriceId: string;
  createdAt: string;
}

// One row of the prices tab: a catalog price, its offer, its market's name, its link if any.
export interface PriceRow {
  price: CatalogPrice;
  offerName: string;
  offerKey: string;
  marketName: string | undefined;
  mapping: PriceMapping | undefined;
}

// A webhook event the provider sent, as GET /v1/admin/billing/webhook-events answers: its
// contents are not kept.
export type WebhookEventStatus = 'RECEIVED' | 'PROCESSED' | 'IGNORED' | 'FAILED';
export interface WebhookEvent {
  id: string;
  externalEventId: string;
  type: string;
  status: WebhookEventStatus;
  attempts: number;
  lastError: string | null;
  receivedAt: string;
  processedAt: string | null;
}

// The instance's billing policies, as GET /v1/admin/billing/settings answers.
export type RefundPolicy = 'FULL_REFUND_REFUNDS_PURCHASE' | 'RECORD_ONLY';
export type CancellationTiming = 'END_OF_PERIOD' | 'IMMEDIATE';
export interface BillingSettings {
  successUrlTemplate: string | null;
  cancelUrlTemplate: string | null;
  portalReturnUrlTemplate: string | null;
  gracePeriodDays: number;
  refundPolicy: RefundPolicy;
  cancellationTiming: CancellationTiming;
  updatedAt: string | null;
}
export type BillingSettingsInput = Omit<BillingSettings, 'updatedAt'>;
// The return addresses, by field.
export type BillingUrlField =
  | 'successUrlTemplate'
  | 'cancelUrlTemplate'
  | 'portalReturnUrlTemplate';

// A role members of the customer's organizations hold, as GET /v1/admin/roles answers: built-in
// (with a key) or custom.
export type RoleScope = 'organization' | 'project';
export interface PlatformRole {
  id: string;
  key: string | null;
  name: string;
  scope: RoleScope;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}
// The permissions Platform enforces, by role scope (GET /v1/admin/permissions).
export type PermissionCatalog = Readonly<Record<RoleScope, readonly string[]>>;
// The body of POST /v1/admin/roles; PATCH takes its name and permissions.
export interface RoleInput {
  name: string;
  scope: RoleScope;
  permissions: string[];
}
// A role's sheet: its name, the Platform permissions checked and the custom ones.
export interface RoleForm {
  name: string;
  checked: string[];
  custom: string[];
}

// The instance's organization settings, as GET /v1/admin/organizations/settings answers.
export interface OrganizationSettings {
  autoCreateOrganization: boolean;
  defaultOrganizationName: string;
  invitationUrlTemplate: string | null;
  accessRequestUrlTemplate: string | null;
  invitationsGrantAccess: boolean;
  personalOrganizationEnabled: boolean;
  ensurePersonalOrganization: boolean;
  teamOrganizationsEnabled: boolean;
  updatedAt: string | null;
}
export type OrganizationSettingsInput = Omit<OrganizationSettings, 'updatedAt'>;
// The instance's project settings, as GET /v1/admin/projects/settings answers.
export type ProjectVisibility = 'organization' | 'restricted';
export interface ProjectSettings {
  defaultVisibility: ProjectVisibility;
  invitationUrlTemplate: string | null;
  accessRequestUrlTemplate: string | null;
  invitationsGrantAccess: boolean;
  updatedAt: string | null;
}
export type ProjectSettingsInput = Omit<ProjectSettings, 'updatedAt'>;
// At a person's first visit: nothing, create a team organization, keep a personal one.
export type FirstVisit = 'nothing' | 'team' | 'personal';
// The screen's form: both settings, the first visit as one choice, the addresses as typed.
export interface OrganizationsForm {
  teamOrganizationsEnabled: boolean;
  personalOrganizationEnabled: boolean;
  firstVisit: FirstVisit;
  defaultOrganizationName: string;
  invitationUrl: string;
  accessRequestUrl: string;
  invitationsGrantAccess: boolean;
  projectVisibility: ProjectVisibility;
  projectInvitationUrl: string;
  projectAccessRequestUrl: string;
  projectInvitationsGrantAccess: boolean;
}
// The placeholders an address must and may hold, each once.
export interface UrlTemplateRule {
  required: readonly string[];
  allowed: readonly string[];
}
// An offer as GET /v1/admin/catalog/offers answers it, as far as the offers list reads it.
export type OfferKind = 'plan' | 'add_on' | 'service';
export interface CatalogTranslation {
  locale: string;
  name: string;
  shortDescription: string | null;
  description: string | null;
  highlights: string[];
  updatedAt: string;
}
export interface CatalogRevision {
  number: number;
  translations: CatalogTranslation[];
  entitlements: {
    key: string;
    type: EntitlementType;
    mode: 'SET' | 'INCREMENT';
    value: boolean | number | 'unlimited';
  }[];
  allocations: {
    unit: string;
    amount: number;
    cadence: AllocationCadence;
    expiration: AllocationExpiration | null;
    expirationDays: number | null;
  }[];
  createdAt: string;
}
export interface CatalogOffer extends CatalogOfferSummary {
  id: string;
  kind: OfferKind;
  group: string | null;
  currentRevision: number;
  revisions: CatalogRevision[];
  createdAt: string;
}
// An offer group, as GET /v1/admin/catalog/groups answers it, as far as the filters read it.
export interface CatalogGroupSummary {
  key: string;
  name: string;
  // SINGLE: one active offer of the group per organization; MULTIPLE: any.
  selection: GroupSelection;
  // SINGLE groups: given to organizations with nothing active in the group.
  defaultOffer?: { offerKey: string; priceId: string } | null;
}
// The offers list's filters: all, or one kind, group (or none) and status.
export interface OfferFilters {
  search: string;
  kind: OfferKind | 'all';
  group: string;
  status: 'all' | 'active' | 'inactive';
}

// What a revision grants (libs/domains/catalog, offer-revision.ts): an entitlement is a boolean
// or a limit; a limit is set, unlimited or increased. An allocation grants credits or a meter's
// quantity on a cadence; credits expire at the end of the period, never, or after some days.
export type EntitlementType = 'boolean' | 'limit';
export type EntitlementChoice = 'SET' | 'INCREMENT' | 'UNLIMITED';
export type AllocationCadence = 'once' | 'week' | 'month' | 'year';
export type AllocationExpiration = 'end_of_period' | 'never' | 'after';
export interface EntitlementRow {
  key: string;
  type: EntitlementType;
  // A limit's mode; a boolean is always set.
  mode: EntitlementChoice;
  // A limit's number as typed, or a boolean's 'true' / 'false'.
  value: string;
}
export interface AllocationRow {
  unit: string;
  amount: string;
  cadence: AllocationCadence;
  // Credits only.
  expiration: AllocationExpiration;
  days: string;
}
// The new offer sheet.
export interface OfferForm {
  key: string;
  name: string;
  kind: OfferKind;
  group: string;
  entitlements: EntitlementRow[];
  allocations: AllocationRow[];
}
// The body of POST /v1/admin/catalog/offers.
// A revision's grants as typed: entitlement and allocation rows.
export type GrantsForm = Pick<OfferForm, 'entitlements' | 'allocations'>;
// What a revision gives, as the API takes it (a new offer's first one, or the next one).
export type RevisionInput = Pick<OfferInput, 'entitlements' | 'allocations'>;
// What moving customers between revisions moved (or scheduled).
export interface MigrationResult {
  subscriptions: number;
  purchases: number;
}
export type MigrationTiming = 'IMMEDIATE' | 'NEXT_PERIOD';
export interface OfferInput {
  key: string;
  name: string;
  kind: OfferKind;
  groupKey: string | null;
  entitlements: {
    key: string;
    type: EntitlementType;
    mode: 'SET' | 'INCREMENT';
    value: boolean | number | 'unlimited';
  }[];
  allocations: {
    unit: string;
    amount: number;
    cadence: AllocationCadence;
    expiration: AllocationExpiration | null;
    expirationDays: number | null;
  }[];
}

// The catalog settings the offer page reads: the languages offers are translated into.
export interface CatalogLocales {
  defaultLocale: string;
  supportedLocales: string[];
}
// An offer's prices under one heading: the default ones (no market) or one market's.
export interface PriceSection {
  market: CatalogMarketSummary | null;
  prices: CatalogPrice[];
}

// The Add a price sheet's fields, as typed: the amount in major units (« 24.00 »), the market's
// key or '' for the default price.
export interface PriceForm {
  market: string;
  type: PriceType;
  amount: string;
  currency: string;
  intervalCount: string;
  interval: PriceInterval;
}
// What POST /v1/admin/catalog/offers/:key/prices takes: the amount in minor units.
export interface PriceInput {
  marketKey: string | null;
  type: PriceType;
  amount: number;
  currency: string;
  interval: PriceInterval | null;
  intervalCount: number;
}

// What PATCH /v1/admin/catalog/offers/:key changes: its internal name, its group (while never sold).
export interface OfferEditInput {
  name?: string;
  groupKey?: string | null;
}
// A translation as typed: the highlights one per line.
export interface TranslationForm {
  name: string;
  shortDescription: string;
  description: string;
  highlights: string;
}
// What PUT …/revisions/:number/translations/:locale takes.
export interface TranslationInput {
  name: string;
  shortDescription: string | null;
  description: string | null;
  highlights: string[];
}

export type GroupSelection = 'SINGLE' | 'MULTIPLE';
// What POST /v1/admin/catalog/groups takes.
export interface GroupInput {
  key: string;
  name: string;
  selection: GroupSelection;
}
// What PATCH /v1/admin/catalog/groups/:key changes.
export interface GroupEditInput {
  name?: string;
  defaultOffer?: { offerKey: string; priceId: string } | null;
}
// A price an offer of a group may be its default at: an offer of the group, a recurring price.
export interface DefaultOfferChoice {
  value: string;
  offerKey: string;
  priceId: string;
  offerName: string;
  price: CatalogPrice;
}

// A market as GET /v1/admin/catalog/markets answers it: countries sharing a currency and prices.
export interface CatalogMarket {
  key: string;
  name: string;
  countries: string[];
  currency: string;
  active: boolean;
}
// What POST /v1/admin/catalog/markets takes.
export interface MarketInput {
  key: string;
  name: string;
  countries: string[];
  currency: string;
}
// What PATCH /v1/admin/catalog/markets/:key changes; its key and currency never change.
export interface MarketEditInput {
  name?: string;
  countries?: string[];
  active?: boolean;
}
// A country already in another active market.
export interface CountryClash {
  country: string;
  market: CatalogMarket;
}

// A price in a market's coverage cell: the market's own, or the default one it falls back to.
export interface CoveragePrice {
  price: CatalogPrice;
  fallback: boolean;
}

// When a change of offer takes effect (libs/domains/catalog, CHANGE_TIMINGS).
export type ChangeTiming = 'IMMEDIATE' | 'NEXT_PERIOD';
// The catalog settings as GET /v1/admin/catalog/settings answers them.
export interface CatalogSettings extends CatalogLocales {
  primaryGroupKey: string | null;
  upgradeTiming: ChangeTiming;
  downgradeTiming: ChangeTiming;
  updatedAt: string | null;
}
// What PUT /v1/admin/catalog/settings changes; fields left out keep their value.
export type CatalogSettingsInput = Partial<Omit<CatalogSettings, 'updatedAt'>>;

// A meter as GET /v1/admin/usage/meters answers it: what the product reports, in a unit.
export interface UsageMeter {
  key: string;
  unit: string;
  description: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}
// What POST /v1/admin/usage/meters takes.
export interface MeterInput {
  key: string;
  unit: string;
  description: string | null;
}
// What PATCH /v1/admin/usage/meters/:key changes; its key and unit never change.
export interface MeterEditInput {
  description?: string | null;
  active?: boolean;
}

// A usage source as GET /v1/admin/usage/sources answers it: a backend reporting usage, with the
// API keys it reports with (their ids).
export interface UsageSource {
  key: string;
  displayName: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  credentials: string[];
}
// What POST /v1/admin/usage/sources takes.
export interface SourceInput {
  key: string;
  displayName: string;
}
// What PATCH /v1/admin/usage/sources/:key changes; its key never changes.
export interface SourceEditInput {
  displayName?: string;
  active?: boolean;
}
// A key a source reports with, as its row shows it: unknown when the key is no longer listed.
export interface SourceKey {
  id: string;
  key?: InstanceApiKey;
  state: ApiKeyState | 'unknown';
}

// A rule of a pricing version: what one unit of a meter costs in credits when the event's
// dimensions match all of the rule's.
export interface PricingRule {
  meter: string;
  dimensions: Record<string, string>;
  rate: number;
  priority: number;
}
// A pricing version as GET /v1/admin/usage/pricing-versions answers it; the last one is in force.
export interface PricingVersion {
  number: number;
  rules: PricingRule[];
  publishedAt: string;
}
// A rule as the editor holds it, typed.
export interface PricingRuleForm {
  uid: number;
  meter: string;
  dimensions: { key: string; value: string }[];
  rate: string;
  priority: string;
}
// A difference between the version in force and the rules about to be published.
export interface PricingChange {
  kind: 'added' | 'removed' | 'changed';
  meter: string;
  dimensions: Record<string, string>;
  from?: PricingRule;
  to?: PricingRule;
}

// What a reservation asking for more credits than available meets: a refusal, or a debt up to
// the limit.
export type ReservationPolicy = 'DENY_OVER_AVAILABLE' | 'ALLOW_DEBT';
// The usage settings as GET /v1/admin/usage/settings answers them.
export interface UsageSettings {
  unitName: string;
  reservationPolicy: ReservationPolicy;
  debtLimit: number;
  reservationDefaultTtlSeconds: number;
  reservationMaxTtlSeconds: number;
  updatedAt: string | null;
}
// What PUT /v1/admin/usage/settings changes; fields left out keep their value.
export type UsageSettingsInput = Partial<Omit<UsageSettings, 'updatedAt'>>;
// A duration as typed: an amount in a unit.
export type DurationUnit = 'minutes' | 'hours' | 'days';
export interface DurationForm {
  amount: string;
  unit: DurationUnit;
}
// The usage settings as the form holds them, typed.
export interface UsageSettingsForm {
  unitName: string;
  reservationPolicy: ReservationPolicy;
  debtLimit: string;
  defaultTtl: DurationForm;
  maxTtl: DurationForm;
}

// An application user's access (libs/domains/identity, ACCESS_LEVELS): granted, or on the waitlist
// (signs in, cannot use the product).
export type AccountAccess = 'GRANTED' | 'WAITLIST';
// An application user as GET /v1/admin/accounts answers it.
export interface CustomerAccount {
  id: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  avatarUrl: string | null;
  locale: string;
  access: AccountAccess;
  createdAt: string;
}

// An offer as an organization's commerce names it.
export interface CommerceOfferSummary {
  key: string;
  name: string;
  kind: 'plan' | 'add_on' | 'service';
}
// The active offer of the instance's primary group, and where it comes from.
export interface PrimaryOffer {
  key: string;
  name: string;
  revision: number;
  origin: 'subscription' | 'purchase';
}
// A subscription as GET /v1/admin/organizations/:id/commerce answers it. AUTONOMOUS renews by
// itself; BILLING is advanced and ended by billing only.
export interface CustomerSubscription {
  id: string;
  organizationId: string;
  offer: CommerceOfferSummary;
  revision: number;
  price: CatalogPrice;
  quantity: number;
  status: 'active' | 'canceled' | 'ended';
  management: 'AUTONOMOUS' | 'BILLING';
  startedAt: string;
  currentPeriod: { start: string; end: string };
  pendingChange: {
    offer: CommerceOfferSummary;
    revision: number;
    price: CatalogPrice;
    quantity: number;
    effectiveAt: string;
  } | null;
  canceledAt: string | null;
  endsAt: string | null;
}
// A subscription as GET /v1/admin/sales/subscriptions lists it (libs/domains/catalog,
// sales-admin.controller.ts): every organization's, with its Sales status.
export type SalesSubscriptionStatus = 'active' | 'past_due' | 'ending' | 'ended';
export interface SalesSubscription extends Omit<CustomerSubscription, 'organizationId' | 'status'> {
  organization: { id: string; name: string | null; ownerEmail: string | null };
  status: SalesSubscriptionStatus;
  renewsAt: string | null;
  graceEndsAt: string | null;
}
// A purchase as GET /v1/admin/sales/purchases lists it: BILLING ones were paid through the payment
// provider and are refunded there; AUTONOMOUS ones are refunded in the console.
export interface SalesPurchase extends Omit<CustomerPurchase, 'organizationId'> {
  organization: SalesSubscription['organization'];
  management: 'AUTONOMOUS' | 'BILLING';
}
export type SalesPurchaseCounts = Record<PurchaseStatus, number> & { purchasedRecently: number };
export type SalesSubscriptionCounts = Record<SalesSubscriptionStatus, number> & {
  endedRecently: number;
};
export type PurchaseStatus = 'completed' | 'refunded';
export interface CustomerPurchase {
  id: string;
  organizationId: string;
  offer: CommerceOfferSummary;
  revision: number;
  price: CatalogPrice;
  quantity: number;
  status: PurchaseStatus;
  purchasedAt: string;
  refundedAt: string | null;
}
// Credits or a meter's quantity granted for a period.
export interface CustomerAllocation {
  id: string;
  unit: string;
  amount: number;
  reason: 'start' | 'renewal' | 'transition' | 'purchase';
  periodStart: string;
  periodEnd: string | null;
  expiresAt: string | null;
  subscriptionId: string | null;
  purchaseId: string | null;
}
export interface OrganizationCommerce {
  entitlements: Record<string, boolean | number | 'unlimited'>;
  primaryOffer: PrimaryOffer | null;
  subscriptions: CustomerSubscription[];
  purchases: CustomerPurchase[];
  allocations: CustomerAllocation[];
}
export type CancelTiming = 'END_OF_PERIOD' | 'IMMEDIATE';
// An organization opened lately in this browser, with what it showed then.
// An organization as GET /v1/admin/organizations lists it (libs/domains/organizations,
// organizations-admin.controller.ts). The owner is the oldest one; name is null for PERSONAL.
export interface CustomerOrganization {
  id: string;
  kind: 'TEAM' | 'PERSONAL';
  name: string | null;
  owner: { accountId: string; email: string } | null;
  memberCount: number;
  createdAt: string;
}

// What the commerce sheet does: subscribe at a recurring price, record a one-time purchase, or
// change a subscription.
export type CommerceSheetMode = 'subscribe' | 'purchase' | 'change';
// What POST /v1/admin/organizations/:id/subscriptions and …/purchases take.
export interface CommerceSaleInput {
  offerKey: string;
  priceId: string;
  quantity?: number;
}
// What PATCH /v1/admin/subscriptions/:id takes; without `effective`, the instance's upgrade or
// downgrade policy decides.
export interface SubscriptionChangeInput {
  offerKey?: string;
  priceId?: string;
  quantity?: number;
  effective?: ChangeTiming;
}

// An organization's credits as GET /v1/admin/organizations/:id/credits answers them: available
// (reservations not deducted), reserved, debt, the period's allowance and use, and the quantities
// included per meter.
export interface OrganizationCredits {
  unitName: string;
  available: number;
  reserved: number;
  debt: number;
  period: { start: string; end: string } | null;
  allowance: number;
  used: number;
  included: {
    meter: string;
    amount: number;
    used: number;
    remaining: number;
    periodStart: string;
    periodEnd: string;
  }[];
}
// What POST /v1/admin/organizations/:id/credit-grants takes.
export interface CreditGrantInput {
  credits: number;
  reason: string;
  expiresAt: string | null;
}

// A credit movement (libs/domains/usage, LEDGER_KINDS): a grant, a consumption, an expiry or an
// adjustment; signed.
export type LedgerKind = 'grant' | 'consumption' | 'expiry' | 'adjustment';
export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  credits: number;
  grantId: string | null;
  usageEventId: string | null;
  createdAt: string;
}

// Early access (libs/domains/early-access, early-access-admin.controller.ts): the profile
// whitelist, and the referral link template.
export interface EarlyAccessProfile {
  code: string;
  createdAt: string;
}
export interface EarlyAccessSettings {
  referralUrlTemplate: string | null;
  updatedAt: string | null;
}

// Contact (libs/domains/contact, contact-admin.controller.ts): the topic whitelist, and the
// addresses told of each new message.
export interface ContactTopic {
  code: string;
  createdAt: string;
}
export interface ContactSettings {
  notificationRecipients: string[];
  updatedAt: string | null;
}
