import {
  ChartNoAxesColumn,
  CreditCard,
  Folder,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  MessageSquare,
  PanelsTopLeft,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  UserCog,
  Users,
  Wallet,
} from '@lucide/vue';
import type {
  LedgerKind,
  PurchaseStatus,
  SalesSubscriptionStatus,
  AccountAccess,
  AdminRole,
  ApiKeyExpiry,
  ApiKeyScopeGroup,
  ApiKeyState,
  CheckState,
  BillingUrlField,
  PaymentPermissionAccess,
  BuiltInProviderType,
  CancellationTiming,
  OAuthProviderField,
  OAuthProviderType,
  SignUpAccess,
  EmailTemplateGroup,
  EmailTemplateView,
  NavEntryDefinition,
  NavGroupDefinition,
  AllocationCadence,
  AllocationExpiration,
  EntitlementChoice,
  EntitlementType,
  OfferKind,
  OfferFilters,
  PageTab,
  RefundPolicy,
  RoleScope,
  FirstVisit,
  ProjectVisibility,
  ReadyStepId,
  SmtpEncryption,
  StatusTone,
  WebhookEventStatus,
  ThemePreference,
} from './console.types';

// The console's pages, by the action names Trame blocks ask their host to resolve. A `:name`
// segment is filled from the record the link is for.
export const CONSOLE_ROUTES: Readonly<Record<string, string>> = {
  overview: '/',
  signIn: '/sign-in',
  setup: '/setup',
  admins: '/admins',
  adminNew: '/admins/new',
  admin: '/admins/:id',
  accountPassword: '/account/password',
  apiKeys: '/api-keys',
  apiKeyNew: '/api-keys/new',
  signInSettings: '/identity',
  signInProviderNew: '/identity/new-provider',
  signInProvider: '/identity/providers/:provider',
  paymentSettings: '/payments',
  paymentConnect: '/payments/connect',
  paymentPrices: '/payments/prices',
  organizationSettings: '/organizations',
  accounts: '/customers/accounts',
  customerOrganizations: '/customers/organizations',
  customerOrganization: '/customers/organizations/:organization',
  customerOrganizationCredits: '/customers/organizations/:organization/credits',
  customerOrganizationLedger: '/customers/organizations/:organization/ledger',
  salesSubscriptions: '/sales/subscriptions',
  salesPurchases: '/sales/purchases',
  offers: '/offers',
  offerNew: '/offers/new',
  offer: '/offers/:offer',
  offerPrices: '/offers/:offer/prices',
  offerPriceNew: '/offers/:offer/prices/new',
  offerRevisionNew: '/offers/:offer/revisions/new',
  offerEdit: '/offers/:offer/edit',
  offerTranslation: '/offers/:offer/revisions/:revision/translations/:locale',
  groups: '/groups',
  groupNew: '/groups/new',
  group: '/groups/:group',
  markets: '/markets',
  marketNew: '/markets/new',
  market: '/markets/:market/edit',
  marketCoverage: '/markets/coverage',
  catalogSettings: '/catalog/settings',
  meters: '/usage/meters',
  meterNew: '/usage/meters/new',
  meter: '/usage/meters/:meter/edit',
  sources: '/usage/sources',
  sourceNew: '/usage/sources/new',
  source: '/usage/sources/:source/edit',
  pricing: '/usage/pricing',
  pricingEdit: '/usage/pricing/edit',
  pricingVersion: '/usage/pricing/versions/:version',
  usageSettings: '/usage/settings',
  earlyAccessSettings: '/growth/early-access/settings',
  contactSettings: '/growth/contact/settings',
  offerTranslations: '/offers/:offer/translations',
  roles: '/roles',
  projectRoles: '/roles/project',
  roleNew: '/roles/new',
  role: '/roles/:role',
  webhookEvents: '/payments/webhooks',
  billingSettings: '/payments/settings',
  emailSettings: '/emails',
  emailTemplates: '/emails/templates',
  emailTemplate: '/emails/templates/:type/:locale',
};

// The pages shown without a session: the sign-in and the first run.
export const PUBLIC_PAGES: readonly string[] = [CONSOLE_ROUTES.signIn!, CONSOLE_ROUTES.setup!];

// The API's routes are on the origin's root: Nuxt's $fetch would otherwise prefix them with the
// console's base URL (/console/), where the API answers its pages instead.
export const API_BASE_URL = '/';

// Platform's health routes, unversioned and public (apps/api, UNVERSIONED_ROUTES).
export const HEALTH_ROUTES = {
  live: '/health/live',
  ready: '/health/ready',
} as const;

// The console's own API routes (libs/domains/admins, admin-session.controller.ts).
export const ADMIN_API = {
  session: '/v1/admin/session',
  setup: '/v1/admin/setup',
  admins: '/v1/admin/admins',
  password: '/v1/admin/session/password',
  // libs/domains/api-keys, api-keys-admin.controller.ts.
  apiKeys: '/v1/admin/api-keys',
  // libs/domains/notifications, email-admin.controller.ts.
  emailSettings: '/v1/admin/email/settings',
  emailTest: '/v1/admin/email/test',
  emailTemplates: '/v1/admin/email/templates',
  // libs/domains/identity, identity-admin.controller.ts.
  identitySettings: '/v1/admin/identity/settings',
  oauthProviders: '/v1/admin/identity/oauth-providers',
  billingProvider: '/v1/admin/billing/provider',
  paymentConnections: '/v1/admin/billing/provider-configurations',
  billingPrices: '/v1/admin/billing/prices',
  webhookEvents: '/v1/admin/billing/webhook-events',
  billingSettings: '/v1/admin/billing/settings',
  catalogOffers: '/v1/admin/catalog/offers',
  catalogMarkets: '/v1/admin/catalog/markets',
  catalogGroups: '/v1/admin/catalog/groups',
  catalogSettings: '/v1/admin/catalog/settings',
  usageMeters: '/v1/admin/usage/meters',
  usageSources: '/v1/admin/usage/sources',
  usagePricing: '/v1/admin/usage/pricing-versions',
  usageSettings: '/v1/admin/usage/settings',
  earlyAccessProfiles: '/v1/admin/early-access/profiles',
  earlyAccessSettings: '/v1/admin/early-access/settings',
  contactTopics: '/v1/admin/contact/topics',
  contactSettings: '/v1/admin/contact/settings',
  accounts: '/v1/admin/accounts',
  organizations: '/v1/admin/organizations',
  subscriptions: '/v1/admin/subscriptions',
  salesSubscriptions: '/v1/admin/sales/subscriptions',
  salesPurchases: '/v1/admin/sales/purchases',
  purchases: '/v1/admin/purchases',
  catalogPrices: '/v1/admin/catalog/prices',
  roles: '/v1/admin/roles',
  permissions: '/v1/admin/permissions',
  organizationSettings: '/v1/admin/organizations/settings',
  projectSettings: '/v1/admin/projects/settings',
} as const;

// The admin API's reads the overview combines: one per block, no summary endpoint.
export const OVERVIEW_API = {
  email: '/v1/admin/email/settings',
  identity: '/v1/admin/identity/settings',
  offers: '/v1/admin/catalog/offers',
  groups: '/v1/admin/catalog/groups',
  markets: '/v1/admin/catalog/markets',
  meters: '/v1/admin/usage/meters',
  apiKeys: '/v1/admin/api-keys',
  provider: '/v1/admin/billing/provider',
  billing: '/v1/admin/billing/settings',
  failedWebhooks: '/v1/admin/billing/webhook-events?status=FAILED',
  organizations: '/v1/admin/organizations/settings',
  projects: '/v1/admin/projects/settings',
} as const;

// The pages the overview's buttons open, by route name: a button shows once its page exists in
// CONSOLE_ROUTES (and the admin's role may use it).
export const OVERVIEW_ACTIONS = {
  emails: 'emailSettings',
  signIn: 'signInSettings',
  offer: 'offerNew',
  payments: 'paymentSettings',
  apiKey: 'apiKeyNew',
  webhooks: 'webhookEvents',
} as const;

// A status pill's colours, by tone: a soft background, its text and its dot.
export const STATUS_TONE_CLASSES: Readonly<Record<StatusTone, { pill: string; dot: string }>> = {
  success: { pill: 'bg-success-soft text-success-foreground', dot: 'bg-success' },
  warning: { pill: 'bg-warning-soft text-warning-foreground', dot: 'bg-warning' },
  danger: { pill: 'bg-destructive-soft text-destructive', dot: 'bg-destructive' },
  info: { pill: 'bg-info-soft text-info-foreground', dot: 'bg-info' },
  neutral: { pill: 'bg-muted text-muted-foreground', dot: 'bg-subtle-foreground' },
};

// The tone of a health check's pill.
export const CHECK_TONES: Readonly<Record<CheckState, StatusTone>> = {
  operational: 'success',
  down: 'danger',
  unknown: 'neutral',
};

// The steps after which the overview treats the instance as running: a first offer, and a key
// the product calls it with.
export const READY_WHEN: readonly ReadyStepId[] = ['offer', 'apiKey'];

// The webhook inbox answers its 100 most recent events: a full page may hide more.
export const WEBHOOK_EVENTS_PAGE = 100;

// Every request changing something, made with the session, carries its CSRF token (ADR-015 § 4).
export const CSRF_HEADER = 'x-csrf-token';
export const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];

// The mutations the console's blocks run through their host (plugins/block-host.ts).
export const CONSOLE_ACTIONS = {
  signOut: 'admin.signOut',
} as const;

// What stands for the setup token in the API's first-run log line, as the setup page shows it.
export const SETUP_TOKEN_PLACEHOLDER = '<token>';

// Managing admins is the owners' (`admin.admins.manage`): its pages.
const MANAGE_ADMINS: readonly string[] = ['adminNew', 'admin'];
// Creating and revoking API keys needs `admin.api-keys.manage`: owners and admins.
const MANAGE_API_KEYS: readonly string[] = ['apiKeyNew', 'apiKeyRevoke'];
// Changing the sign-in settings and providers needs `admin.identity.write`: owners and admins.
const MANAGE_SIGN_IN: readonly string[] = [
  'signInSettingsEdit',
  'signInProviderNew',
  'signInProvider',
];
// Connecting a payment provider needs `admin.billing.write`: owners and admins.
// Creating, changing and deleting roles needs `admin.organizations.write`: owners and admins.
const MANAGE_ROLES: readonly string[] = ['roleNew', 'role', 'roleDelete'];
// Creating and changing offers needs `admin.catalog.write`: owners and admins.
const MANAGE_CATALOG: readonly string[] = [
  'offerNew',
  'offerActivate',
  'priceActivate',
  'offerPriceNew',
  'offerRevisionNew',
  'revisionMigrate',
  'offerEdit',
  'offerTranslation',
  'groupNew',
  'group',
  'groupDelete',
  'marketNew',
  'market',
  'catalogSettingsEdit',
];
// Declaring and changing meters and sources needs `admin.usage.manage`: owners and admins.
const MANAGE_USAGE: readonly string[] = [
  'meterNew',
  'meter',
  'sourceNew',
  'source',
  'pricingEdit',
  'usageSettingsEdit',
];
// Changing the organization and project settings needs `admin.organizations.write` and
// `admin.projects.write`: owners and admins.
const MANAGE_ORGANIZATIONS: readonly string[] = ['organizationSettingsEdit'];
const MANAGE_CUSTOMERS: readonly string[] = ['accountAccessEdit', 'commerceEdit', 'creditsGrant'];
const MANAGE_GROWTH: readonly string[] = ['earlyAccessEdit', 'contactEdit'];
const MANAGE_PAYMENTS: readonly string[] = [
  'paymentConnect',
  'paymentDisconnect',
  'paymentRetire',
  'paymentPriceLink',
  'billingSettingsEdit',
];
// Changing the email settings and sending a test email need `admin.email.write`: owners and admins.
const MANAGE_EMAILS: readonly string[] = ['emailSettingsEdit', 'emailTest', 'emailTemplateEdit'];

// The pages and actions a role may not use: the host hides them (a read-only admin sees the
// screens without their actions) and the console does not open them. The API refuses them anyway.
export const ROLE_DENIED_ACTIONS: Readonly<Record<AdminRole, readonly string[]>> = {
  owner: [],
  admin: MANAGE_ADMINS,
  'read-only': [
    ...MANAGE_ADMINS,
    ...MANAGE_API_KEYS,
    ...MANAGE_SIGN_IN,
    ...MANAGE_PAYMENTS,
    ...MANAGE_EMAILS,
    ...MANAGE_ROLES,
    ...MANAGE_CATALOG,
    ...MANAGE_USAGE,
    ...MANAGE_ORGANIZATIONS,
    ...MANAGE_CUSTOMERS,
    ...MANAGE_GROWTH,
  ],
};

// The roles, from the most to the least able (libs/domains/admins, ADMIN_ROLES).
export const ADMIN_ROLES: readonly AdminRole[] = ['owner', 'admin', 'read-only'];

// The API's error codes the console words itself; any other answers with the generic failure.
export const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  ADMIN_CREDENTIALS_INVALID: 'errors.credentials',
  ADMIN_SETUP_TOKEN_INVALID: 'errors.setupToken',
  ADMIN_SETUP_CLOSED: 'errors.setupClosed',
  ADMIN_EMAIL_TAKEN: 'errors.emailTaken',
  ADMIN_NOT_FOUND: 'errors.adminNotFound',
  ADMIN_LAST_OWNER: 'errors.lastOwner',
  ADMIN_PASSWORD_INVALID: 'errors.passwordInvalid',
  API_KEY_NOT_FOUND: 'errors.apiKeyNotFound',
  EMAIL_NOT_CONFIGURED: 'errors.emailNotConfigured',
  EMAIL_TEMPLATE_NOT_FOUND: 'errors.emailTemplateNotFound',
  UNKNOWN_EMAIL_TYPE: 'errors.emailTemplateNotFound',
  INSUFFICIENT_SCOPE: 'errors.insufficientScope',
  RATE_LIMITED: 'errors.rateLimited',
  INVALID_REQUEST: 'errors.invalid',
  OAUTH_PROVIDER_NOT_CONFIGURED: 'errors.providerNotFound',
  PROVIDER_CREDENTIALS_REJECTED: 'errors.paymentCredentialsRejected',
  PROVIDER_UNAVAILABLE: 'errors.paymentProviderUnavailable',
  CONFIGURATION_KEY_TAKEN: 'errors.paymentKeyTaken',
  CONFIGURATION_ACTIVE: 'errors.paymentConfigurationActive',
  CONFIGURATION_IN_USE: 'errors.paymentConfigurationInUse',
  BILLING_NOT_CONFIGURED: 'errors.billingNotConfigured',
  OFFER_KEY_TAKEN: 'errors.offerKeyTaken',
  OFFER_GROUP_NOT_FOUND: 'errors.offerGroupNotFound',
  OFFER_GROUP_KEY_TAKEN: 'errors.offerGroupKeyTaken',
  OFFER_GROUP_IN_USE: 'errors.offerGroupInUse',
  OFFER_NOT_FOUND: 'errors.offerNotFound',
  PRICE_CADENCE_TAKEN: 'errors.priceCadenceTaken',
  MARKET_NOT_FOUND: 'errors.marketNotFound',
  MARKET_KEY_TAKEN: 'errors.marketKeyTaken',
  REVISION_NOT_FOUND: 'errors.revisionNotFound',
  OFFER_IN_USE: 'errors.offerInUse',
  TRANSLATION_NOT_FOUND: 'errors.translationNotFound',
  ROLE_NOT_FOUND: 'errors.roleNotFound',
  ROLE_PROTECTED: 'errors.roleProtected',
  ROLE_IN_USE: 'errors.roleInUse',
  ROLE_NAME_TAKEN: 'errors.roleNameTaken',
  PROVIDER_PRICE_NOT_FOUND: 'errors.providerPriceNotFound',
  PRICE_NOT_FOUND: 'errors.catalogPriceNotFound',
  PRICE_MAPPING_NOT_FOUND: 'errors.priceMappingNotFound',
  METER_KEY_TAKEN: 'errors.meterKeyTaken',
  METER_NOT_FOUND: 'errors.meterNotFound',
  USAGE_SOURCE_KEY_TAKEN: 'errors.sourceKeyTaken',
  USAGE_SOURCE_NOT_FOUND: 'errors.sourceNotFound',
  API_KEY_ALREADY_LINKED: 'errors.apiKeyAlreadyLinked',
  ACCOUNT_NOT_FOUND: 'errors.accountNotFound',
  ORGANIZATION_NOT_FOUND: 'errors.organizationNotFound',
  SUBSCRIPTION_NOT_FOUND: 'errors.subscriptionNotFound',
  SUBSCRIPTION_ENDED: 'errors.subscriptionEnded',
  SUBSCRIPTION_BILLING_MANAGED: 'errors.subscriptionBillingManaged',
  PURCHASE_NOT_FOUND: 'errors.purchaseNotFound',
  GROUP_ALREADY_ACTIVE: 'errors.groupAlreadyActive',
  PROFILE_ALREADY_EXISTS: 'errors.profileTaken',
  PROFILE_NOT_FOUND: 'errors.profileNotFound',
  TOPIC_ALREADY_EXISTS: 'errors.topicTaken',
  TOPIC_NOT_FOUND: 'errors.topicNotFound',
};

export const CONSOLE_LOCALES = ['en', 'fr'] as const;

// The main menu, in order: a page, a section whose pages open under it, or the settings, whose
// menu replaces this one. A page the admin's role may not open is left out, and an entry left
// without a page disappears. Infrastructure is Cloud only, like the application switcher: a
// self-hosted instance shows neither.
export const CONSOLE_NAV: readonly NavEntryDefinition[] = [
  { id: 'overview', icon: PanelsTopLeft, route: 'overview' },
  {
    id: 'customers',
    icon: Users,
    items: [
      { id: 'customerOrganizations', route: 'customerOrganizations' },
      { id: 'accounts', route: 'accounts' },
    ],
  },
  {
    id: 'sales',
    icon: Wallet,
    items: [
      { id: 'salesSubscriptions', route: 'salesSubscriptions' },
      { id: 'salesPurchases', route: 'salesPurchases' },
    ],
  },
  {
    id: 'offers',
    icon: ShoppingBag,
    items: [
      { id: 'offers', route: 'offers' },
      { id: 'groups', route: 'groups' },
      { id: 'markets', route: 'markets' },
      { id: 'meters', route: 'meters' },
      { id: 'sources', route: 'sources' },
      { id: 'pricing', route: 'pricing' },
    ],
  },
  { id: 'earlyAccess', icon: Sparkles, route: 'earlyAccessSettings' },
  { id: 'contact', icon: MessageSquare, route: 'contactSettings' },
  { id: 'settings', icon: Settings, settings: true },
];

// The settings menu, by group: it replaces the main menu on a settings page.
export const SETTINGS_NAV: readonly NavGroupDefinition[] = [
  {
    id: 'instance',
    items: [
      { id: 'signIn', route: 'signInSettings', icon: LogIn },
      { id: 'roles', route: 'roles', icon: Shield },
      { id: 'organizations', route: 'organizationSettings', icon: Folder },
      { id: 'emails', route: 'emailSettings', icon: Mail },
      { id: 'apiKeys', route: 'apiKeys', icon: KeyRound },
    ],
  },
  {
    id: 'commerce',
    items: [
      { id: 'catalogSettings', route: 'catalogSettings', icon: ShoppingBag },
      { id: 'usageSettings', route: 'usageSettings', icon: ChartNoAxesColumn },
      { id: 'payments', route: 'paymentSettings', icon: CreditCard },
    ],
  },
  { id: 'access', items: [{ id: 'admins', route: 'admins', icon: UserCog }] },
  { id: 'account', items: [{ id: 'password', route: 'accountPassword', icon: Lock }] },
];

// A per-viewer convenience, kept in the browser: the colour scheme. Losing it only brings the
// default back.
export const THEME_STORAGE_KEY = 'console_theme';
export const THEME_PREFERENCES: readonly ThemePreference[] = ['light', 'system', 'dark'];

// Below this width, the sidebar moves into a drawer opened from the top bar.
export const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

// The runtime scopes a new key may hold, by area and in the design's order (apps/api,
// RUNTIME_AREAS). Data scopes (ADR-014) are not offered here yet.
export const API_KEY_SCOPE_GROUPS: readonly ApiKeyScopeGroup[] = [
  { id: 'signIn', scopes: ['auth.flows'] },
  { id: 'users', scopes: ['users.act', 'forms.submit'] },
  { id: 'projects', scopes: ['projects.read', 'projects.write'] },
  { id: 'billing', scopes: ['catalog.read', 'billing.read', 'billing.manage'] },
  { id: 'usage', scopes: ['usage.read', 'usage.write'] },
];

// When a new key expires: never by default, after a number of days, or on a chosen date.
export const API_KEY_EXPIRIES: readonly ApiKeyExpiry[] = ['never', '30', '90', '365', 'date'];

// A row shows this many scopes, then how many more.
export const API_KEY_SCOPES_SHOWN = 3;

// The tone of a key's status pill: active, expired, revoked.
export const API_KEY_STATE_TONES: Readonly<Record<ApiKeyState, StatusTone>> = {
  active: 'success',
  expired: 'warning',
  revoked: 'neutral',
};

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

// The emails page's tabs: a tab shows once its page exists in CONSOLE_ROUTES.
export const EMAIL_TABS: readonly PageTab[] = [
  { id: 'sending', route: 'emailSettings' },
  { id: 'templates', route: 'emailTemplates' },
];

// The two ways to encrypt the SMTP connection, and the port each one usually goes with: choosing
// one moves a usual port to the other's.
export const SMTP_ENCRYPTIONS: readonly SmtpEncryption[] = ['starttls', 'tls'];
export const SMTP_ENCRYPTION_PORTS: Readonly<Record<SmtpEncryption, number>> = {
  starttls: 587,
  tls: 465,
};

// The languages emails are built in (libs/domains/notifications, BUILT_IN_TEMPLATE_LOCALES): the
// choices for a user who has none.
export const EMAIL_LOCALES: readonly string[] = ['en', 'fr'];

// What a refused test email asks to check, by the SMTP error code the API reports; any other code
// is shown as it is.
export const SMTP_FAILURES: Readonly<Record<string, string>> = {
  EAUTH: 'auth',
  ENOAUTH: 'auth',
  ECONNECTION: 'connection',
  ETIMEDOUT: 'connection',
  ESOCKET: 'connection',
  EDNS: 'connection',
  ETLS: 'tls',
  EREQUIRETLS: 'tls',
  EENVELOPE: 'envelope',
  EMESSAGE: 'envelope',
};

// The emails Platform sends, by area and in the design's order (libs/domains/notifications,
// EMAIL_TYPES). An email the API does not list is not shown.
export const EMAIL_TEMPLATE_GROUPS: readonly EmailTemplateGroup[] = [
  { id: 'account', types: ['email_verification_code', 'password_reset'] },
  {
    id: 'organizations',
    types: [
      'organization_invitation',
      'access_request_received',
      'access_request_accepted',
      'access_request_refused',
    ],
  },
  {
    id: 'projects',
    types: [
      'project_invitation',
      'project_access_request_received',
      'project_access_request_accepted',
      'project_access_request_refused',
    ],
  },
  { id: 'contact', types: ['contact_message_received'] },
];

export const EMAIL_TEMPLATE_VIEWS: readonly EmailTemplateView[] = ['html', 'text', 'preview'];

// What the preview puts in each placeholder; a variable without a sample shows its name.
export const EMAIL_SAMPLE_VALUES: Readonly<Record<string, string>> = {
  firstName: 'Camille',
  name: 'Camille Martin',
  email: 'camille@example.com',
  requesterName: 'Camille Martin',
  requesterEmail: 'camille@example.com',
  inviterName: 'Alex Dupont',
  organizationName: 'Acme',
  projectName: 'Website',
  roleName: 'Member',
  topic: 'Pricing',
  message: 'Hello, I would like to know more.',
  code: '482916',
  expiresInMinutes: '60',
  expiresInDays: '7',
  resetUrl: 'https://example.com/reset',
  invitationUrl: 'https://example.com/invitation',
  reviewUrl: 'https://example.com/review',
};

// A `{{variable}}` placeholder, as the API reads them (TEMPLATE_VARIABLE_PATTERN).
export const TEMPLATE_VARIABLE_PATTERN = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g;

// Escaped in a preview's values, as the API escapes them in the HTML it sends.
export const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// The access a new account may get, in the design's order.
export const SIGN_UP_ACCESSES: readonly SignUpAccess[] = ['GRANTED', 'WAITLIST'];

// The reset page's address holds the reset token where `{token}` is (libs/domains/identity).
export const RESET_TOKEN_PLACEHOLDER = '{token}';

// The built-in sign-in services, in the design's order: each one once, under its own id. OIDC
// providers are listed apart, as many as the instance adds.
export const BUILT_IN_PROVIDERS: readonly BuiltInProviderType[] = [
  'google',
  'github',
  'microsoft',
  'apple',
  'gitlab',
  'linkedin',
  'discord',
  'slack',
];

// A service's name, as people know it: not translated.
export const PROVIDER_NAMES: Readonly<Record<BuiltInProviderType, string>> = {
  google: 'Google',
  github: 'GitHub',
  microsoft: 'Microsoft',
  apple: 'Apple',
  gitlab: 'GitLab',
  linkedin: 'LinkedIn',
  discord: 'Discord',
  slack: 'Slack',
};

// The fields each service's sheet shows beyond the common ones (libs/domains/identity,
// configureOAuthProviderSchema): Apple signs its client secret with a .p8 key, Microsoft may name
// an Entra ID tenant, GitLab may be self-hosted, an OIDC provider has its own id.
export const PROVIDER_FIELDS: Readonly<Record<OAuthProviderType, readonly OAuthProviderField[]>> = {
  google: ['clientSecret'],
  github: ['clientSecret'],
  microsoft: ['clientSecret', 'tenantId'],
  apple: ['teamId', 'keyId', 'privateKey'],
  gitlab: ['clientSecret', 'issuer'],
  linkedin: ['clientSecret'],
  discord: ['clientSecret'],
  slack: ['clientSecret'],
  oidc: ['id', 'clientSecret', 'discoveryUrl', 'scopes'],
};

// The API's rules for a provider (libs/domains/identity, identity.constants.ts), checked before
// sending so the sheet points at the field: the API only says the request is invalid.
export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;
// Ids an OIDC provider may not take: the built-in services' and the password method's.
export const RESERVED_PROVIDER_IDS: readonly string[] = [...BUILT_IN_PROVIDERS, 'password'];
export const PROVIDER_LABEL_MAX_LENGTH = 60;
export const PROVIDER_CLIENT_ID_MAX_LENGTH = 255;
export const PROVIDER_SECRET_MAX_LENGTH = 1024;
export const APPLE_PRIVATE_KEY_MAX_LENGTH = 4096;
export const PROVIDER_URL_MAX_LENGTH = 500;
export const APPLE_ID_PATTERN = /^[A-Z0-9]{10}$/;
export const MICROSOFT_TENANT_PATTERN = /^[A-Za-z0-9.-]{1,100}$/;
export const OIDC_SCOPE_PATTERN = /^[\x21\x23-\x5B\x5D-\x7E]{1,100}$/;
export const OIDC_MAX_SCOPES = 20;
export const DEFAULT_OIDC_SCOPES: readonly string[] = ['openid', 'email', 'profile'];
// What the API uses when Microsoft's tenant or GitLab's address is left empty.
export const MICROSOFT_DEFAULT_TENANT = 'common';
export const GITLAB_DEFAULT_ISSUER = 'https://gitlab.com';

// The Payments screen's tabs: each shows once its page exists.
export const PAYMENT_TABS: readonly PageTab[] = [
  { id: 'provider', route: 'paymentSettings' },
  { id: 'prices', route: 'paymentPrices' },
  { id: 'webhooks', route: 'webhookEvents' },
  { id: 'settings', route: 'billingSettings' },
];

// A payment provider's name, as people know it: not translated. One the console does not know
// shows by its id.
export const BILLING_PROVIDER_NAMES: Readonly<Record<string, string>> = { stripe: 'Stripe' };

export const PAYMENT_SECRET_MAX_LENGTH = 500;
export const PAYMENT_BASE_URL_MAX_LENGTH = 500;

// The access each permission a restricted Stripe key needs (docs/BILLING.md § 7): the API names
// the missing ones in details.permissions, the level depends on the name only.
export const PAYMENT_PERMISSION_ACCESS: Readonly<Record<string, PaymentPermissionAccess>> = {
  account: 'read',
  prices: 'read',
  customers: 'write',
  checkout_sessions: 'write',
  subscriptions: 'write',
  subscription_schedules: 'write',
  customer_portal: 'write',
  webhook_endpoints: 'write',
};
// Where a connection receives its provider's events, on the instance's own host.
export const PAYMENT_WEBHOOK_PREFIX = '/v1/billing/webhooks';

// How long a Copy button says « Copied ».
export const COPIED_RESET_MS = 2000;

// The fields PRICE_MISMATCH may name (libs/domains/billing, comparable price), in the order the
// tab lists them.
export const PRICE_MATCH_FIELDS: readonly string[] = [
  'type',
  'currency',
  'amount',
  'interval',
  'intervalCount',
  'active',
];
export const EXTERNAL_PRICE_ID_MAX_LENGTH = 255;

// The webhook inbox's filters, in the design's order: none, then each status.
export const WEBHOOK_EVENT_FILTERS: readonly (WebhookEventStatus | 'ALL')[] = [
  'ALL',
  'FAILED',
  'RECEIVED',
  'PROCESSED',
  'IGNORED',
];
export const WEBHOOK_EVENT_TONES: Readonly<Record<WebhookEventStatus, StatusTone>> = {
  FAILED: 'danger',
  RECEIVED: 'info',
  PROCESSED: 'success',
  IGNORED: 'neutral',
};

// The billing policies' choices and limits (libs/domains/billing, billing.constants.ts).
export const REFUND_POLICIES: readonly RefundPolicy[] = [
  'FULL_REFUND_REFUNDS_PURCHASE',
  'RECORD_ONLY',
];
export const CANCELLATION_TIMINGS: readonly CancellationTiming[] = ['END_OF_PERIOD', 'IMMEDIATE'];
export const MAX_GRACE_PERIOD_DAYS = 60;
export const BILLING_URL_FIELDS: readonly BillingUrlField[] = [
  'successUrlTemplate',
  'cancelUrlTemplate',
  'portalReturnUrlTemplate',
];
export const BILLING_URL_MAX_LENGTH = 500;

// The roles screen's tabs: organization roles, then project roles.
export const ROLE_TABS: readonly PageTab[] = [
  { id: 'organization', route: 'roles' },
  { id: 'project', route: 'projectRoles' },
];
export const ROLE_SCOPES: readonly RoleScope[] = ['organization', 'project'];
// The role every organization has an owner of: it always holds every permission and cannot be
// changed (libs/domains/organizations, OWNER_ROLE_KEY).
export const OWNER_ROLE_KEY = 'owner';
// The role rules (libs/domains/organizations, organizations.constants.ts).
export const ROLE_NAME_MAX_LENGTH = 50;
export const MAX_ROLE_PERMISSIONS = 100;
export const CUSTOM_PERMISSION_PATTERN = /^[a-z][a-z0-9-]{0,30}:[a-z][a-z0-9._-]{0,63}$/;
// A row shows this many permissions, then how many more.
export const ROLE_PERMISSIONS_SHOWN = 3;
// The built-in roles' order on the roles screen (libs/domains/organizations, BUILT_IN_ROLE_KEYS).
export const BUILT_IN_ROLE_ORDER: readonly string[] = [
  'owner',
  'admin',
  'member',
  'editor',
  'viewer',
];

// What happens at a person's first visit with access and no organization (libs/domains/
// organizations, organization-settings.ts): nothing, a team organization, a personal one kept.
export const FIRST_VISITS: readonly FirstVisit[] = ['nothing', 'team', 'personal'];
export const PROJECT_VISIBILITIES: readonly ProjectVisibility[] = ['organization', 'restricted'];
// The organization and project rules (libs/domains/organizations and projects, *.constants.ts).
export const ORGANIZATION_NAME_MAX_LENGTH = 100;
export const URL_TEMPLATE_MAX_LENGTH = 500;
export const TOKEN_PLACEHOLDER = '{token}';
export const ORGANIZATION_ID_PLACEHOLDER = '{organizationId}';
export const PROJECT_ID_PLACEHOLDER = '{projectId}';
export const REQUEST_ID_PLACEHOLDER = '{requestId}';
export const FIRST_NAME_PLACEHOLDER = '{firstName}';
// The kinds of offer, in the design's order (libs/domains/catalog, OFFER_KINDS).
export const OFFER_KINDS: readonly OfferKind[] = ['plan', 'add_on', 'service'];
export const OFFER_STATUS_FILTERS: readonly OfferFilters['status'][] = [
  'all',
  'active',
  'inactive',
];
// The group filter's values beside a group key: every offer, or the offers in no group.
export const ALL_GROUPS = '*';
export const NO_GROUP = '';

// The rules of an offer and what its revision grants (libs/domains/catalog, catalog.constants.ts).
export const OFFER_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,49}$/;
export const OFFER_NAME_MAX_LENGTH = 100;
export const ENTITLEMENT_KEY_PATTERN = /^[a-z][a-z0-9_.:-]{0,63}$/;
export const METER_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,63}$/;
export const CREDITS_UNIT = 'credits';
export const METER_UNIT_PREFIX = 'meter:';
export const UNLIMITED = 'unlimited';
export const LIMIT_MAX = 1_000_000_000;
export const ALLOCATION_AMOUNT_MAX = 1_000_000_000_000;
export const EXPIRATION_DAYS_MAX = 3650;
export const MAX_ENTITLEMENTS_PER_REVISION = 100;
export const MAX_ALLOCATIONS_PER_REVISION = 20;
export const ENTITLEMENT_TYPES: readonly EntitlementType[] = ['limit', 'boolean'];
export const ENTITLEMENT_CHOICES: readonly EntitlementChoice[] = ['SET', 'INCREMENT', 'UNLIMITED'];
export const ALLOCATION_CADENCES: readonly AllocationCadence[] = ['once', 'week', 'month', 'year'];
export const ALLOCATION_EXPIRATIONS: readonly AllocationExpiration[] = [
  'end_of_period',
  'never',
  'after',
];

// The offer page's tabs: its revisions, prices and translations.
export const OFFER_TABS: readonly PageTab[] = [
  { id: 'revisions', route: 'offer' },
  { id: 'prices', route: 'offerPrices' },
  { id: 'translations', route: 'offerTranslations' },
];

// A price's rules (libs/domains/catalog, catalog.constants.ts and price.ts).
export const PRICE_TYPES = ['recurring', 'one_time'] as const;
export const PRICE_INTERVALS = ['month', 'year'] as const;
export const INTERVAL_COUNT_MAX = 12;
export const PRICE_AMOUNT_MAX = 100_000_000_00;
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;

// When customers move to another revision: now (allocations adjust, credits already granted this
// period are not granted twice) or at the end of each subscription period.
export const MIGRATION_TIMINGS = ['IMMEDIATE', 'NEXT_PERIOD'] as const;

// A translation's limits (libs/domains/catalog, catalog.constants.ts).
export const TRANSLATION_NAME_MAX_LENGTH = 100;
export const SHORT_DESCRIPTION_MAX_LENGTH = 300;
export const DESCRIPTION_MAX_LENGTH = 5000;
export const MAX_HIGHLIGHTS = 20;
export const HIGHLIGHT_MAX_LENGTH = 200;

// An offer group's rules (libs/domains/catalog, catalog.constants.ts).
export const GROUP_KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,49}$/;
export const GROUP_SELECTIONS = ['SINGLE', 'MULTIPLE'] as const;

// A market's rules (libs/domains/catalog, catalog.constants.ts).
export const MARKET_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
export const COUNTRY_PATTERN = /^[A-Z]{2}$/;
export const MAX_COUNTRIES_PER_MARKET = 250;
// How many country chips a market's row shows before « + N ».
export const MARKET_COUNTRIES_SHOWN = 6;
// The unknown region of ISO 3166-1 (user-assigned): no market's country.
export const UNKNOWN_REGION = 'ZZ';

// The markets screen's tabs.
export const MARKET_TABS: readonly PageTab[] = [
  { id: 'markets', route: 'markets' },
  { id: 'coverage', route: 'marketCoverage' },
];

// The catalog settings' rules (libs/domains/catalog, catalog.constants.ts).
export const CHANGE_TIMINGS = ['IMMEDIATE', 'NEXT_PERIOD'] as const;
export const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;
export const MAX_SUPPORTED_LOCALES = 50;

// A meter's rules (libs/domains/usage, usage.constants.ts); its key follows METER_KEY_PATTERN.
export const METER_UNIT_MAX_LENGTH = 30;
export const METER_DESCRIPTION_MAX_LENGTH = 300;
// A usage source's rules (libs/domains/usage, usage.constants.ts), and the scope a key needs to
// report usage (libs/shared/http, http.constants.ts).
export const SOURCE_KEY_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,49}$/;
export const SOURCE_NAME_MAX_LENGTH = 100;
export const USAGE_REPORT_SCOPE = 'usage.write';
// A pricing version's rules (libs/domains/usage, usage.constants.ts and pricing-version.ts).
export const DIMENSION_KEY_PATTERN = /^[a-z][a-z0-9_.-]{0,31}$/;
export const DIMENSION_VALUE_MAX_LENGTH = 64;
export const MAX_DIMENSIONS = 10;
export const MAX_RULES_PER_VERSION = 500;
export const RATE_MAX = 1_000_000;
// A rate in credits per unit: 6 decimals at most.
export const RATE_PATTERN = /^\d+([.,]\d{1,6})?$/;
export const PRIORITY_PATTERN = /^-?\d+$/;
// The usage settings' rules (libs/domains/usage, usage.constants.ts and usage-settings.ts).
export const USAGE_UNIT_NAME_MAX_LENGTH = 50;
export const RESERVATION_POLICIES = ['DENY_OVER_AVAILABLE', 'ALLOW_DEBT'] as const;
export const RESERVATION_TTL_MIN_SECONDS = 60;
export const RESERVATION_TTL_MAX_SECONDS = 7 * 86_400;
export const DEBT_LIMIT_MAX = 1_000_000_000;
// The units a reservation's duration is typed in, in seconds.
export const DURATION_UNITS = { minutes: 60, hours: 3600, days: 86_400 } as const;

// A subscription's status in the Sales list (libs/domains/catalog, SALES_SUBSCRIPTION_STATUSES), in
// the order of its chips, and its pill.
export const SALES_SUBSCRIPTION_STATUSES: readonly SalesSubscriptionStatus[] = [
  'active',
  'past_due',
  'ending',
  'ended',
];
// A purchase's status (libs/domains/catalog, PURCHASE_STATUSES), in the order of its chips, and
// its pill.
export const SALES_PURCHASE_STATUSES: readonly PurchaseStatus[] = ['completed', 'refunded'];
export const SALES_PURCHASE_TONES: Readonly<Record<PurchaseStatus, StatusTone>> = {
  completed: 'success',
  refunded: 'neutral',
};
export const SALES_SUBSCRIPTION_TONES: Readonly<Record<SalesSubscriptionStatus, StatusTone>> = {
  active: 'success',
  past_due: 'danger',
  ending: 'warning',
  ended: 'neutral',
};

// An account's access to the product (libs/domains/identity, ACCESS_LEVELS), and its pill.
export const ACCOUNT_ACCESS_TONES: Readonly<Record<AccountAccess, StatusTone>> = {
  GRANTED: 'success',
  WAITLIST: 'warning',
};

export const ORGANIZATION_TABS: readonly PageTab[] = [
  { id: 'commerce', route: 'customerOrganization' },
  { id: 'credits', route: 'customerOrganizationCredits' },
  { id: 'ledger', route: 'customerOrganizationLedger' },
];
// When a subscription stops (libs/domains/catalog, CANCEL_TIMINGS): at the end of the period paid
// for, or now.
export const CANCEL_TIMINGS = ['END_OF_PERIOD', 'IMMEDIATE'] as const;
// How many of an add-on a subscription or a purchase takes (libs/domains/catalog, QUANTITY_MAX).
export const QUANTITY_MAX = 10_000;
// A grant of credits by hand (libs/domains/usage, MAX_CREDITS and GRANT_REASON_MAX_LENGTH): a
// positive amount with up to 6 decimals, and why.
export const GRANT_CREDITS_MAX = 1_000_000_000;
export const GRANT_CREDITS_PATTERN = /^\d+([.,]\d{1,6})?$/;
export const GRANT_REASON_MAX_LENGTH = 200;
// The ledger's pages (libs/domains/usage, LEDGER_PAGE_SIZE): a full page may have older entries.
export const LEDGER_PAGE_SIZE = 100;
// A ledger entry's pill: credits in, usage, expiry, adjustment.
export const LEDGER_KIND_TONES: Readonly<Record<LedgerKind, StatusTone>> = {
  grant: 'success',
  consumption: 'neutral',
  expiry: 'warning',
  adjustment: 'neutral',
};

// The growth whitelists' codes (libs/domains/early-access, PROFILE_CODE_PATTERN; libs/domains/
// contact, TOPIC_CODE_PATTERN): a capital, then capitals, digits and _, up to 50.
export const GROWTH_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,49}$/;
// The referral link template (libs/domains/early-access): an absolute http(s) address holding
// {code} once, up to 500 characters.
export const REFERRAL_CODE_PLACEHOLDER = '{code}';
export const REFERRAL_URL_TEMPLATE_MAX_LENGTH = 500;
export const REFERRAL_URL_PROTOCOLS: readonly string[] = ['https:', 'http:'];
// The addresses told of each new contact message (libs/domains/contact): up to 10.
export const MAX_NOTIFICATION_RECIPIENTS = 10;
export const NOTIFICATION_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const NOTIFICATION_EMAIL_MAX_LENGTH = 254;
