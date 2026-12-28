// The console's pages, by name. A `:name` segment is filled from the record the link is for
// (routePath). The paths are the Nuxt console's, so links and bookmarks keep working.
export const ROUTES = {
  overview: '/',
  // The admins' email and password in self-hosted mode, the platform's developers' in cloud mode
  // (ADR-022 § 3).
  signIn: '/sign-in',
  // Cloud mode only: a developer's sign-up, its email code, and creating an application. Their
  // first segments are slugs no application can take (#362).
  signUp: '/sign-up',
  signUpVerify: '/sign-up/verify',
  // Cloud mode only, signed in or not: a forgotten password, and the page its emailed link opens
  // (the token after its `#`). Under `sign-in`, a segment no slug can take.
  passwordForgot: '/sign-in/forgot',
  passwordReset: '/sign-in/reset',
  // Cloud mode only: where the platform returns after a GitHub or Google sign-in, `?error=` when
  // it failed.
  oauthCallback: '/sign-in/callback',
  // Cloud mode only: a sign-in waiting for its second factor, after the password, a provider or a
  // password reset. The platform keeps the attempt in its cookie.
  twoFactorSignIn: '/sign-in/two-factor',
  newApplication: '/new',
  // Cloud mode only, signed in or not: the page an invitation email links to (the token after its
  // `#`). Its segment is one no slug can take (#362).
  invitation: '/invitations',
  // Self-hosted mode only (INSTANCE_LEVEL_ROUTES): the first run, managing admins, one's password
  // and one's sales notifications.
  setup: '/setup',
  adminNew: '/admins/new',
  admin: '/admins/:id',
  // The developer's own account in cloud mode; a self-hosted admin's is its password.
  account: '/account',
  accountSecurity: '/account/security',
  accountPassword: '/account/password',
  accountNotifications: '/account/notifications',
  // Cloud mode only: the open application's own settings, under `settings`, a segment no slug
  // can take (#362).
  applicationSettings: '/settings/general',
  // Cloud mode only: the open application's workspace, its team and its own settings.
  workspaceTeam: '/workspace/team',
  workspaceSettings: '/workspace/general',
  admins: '/admins',
  apiKeys: '/api-keys',
  adminKeys: '/admin-keys',
  adminKeyNew: '/admin-keys/new',
  auditLog: '/audit-log',
  apiKeyNew: '/api-keys/new',
  webhooks: '/webhooks',
  webhookNew: '/webhooks/new',
  webhookEndpoint: '/webhooks/:id',
  webhookEdit: '/webhooks/:id/edit',
  webhookDelivery: '/webhooks/:id/deliveries/:delivery',
  signInSettings: '/identity',
  signInProviderNew: '/identity/new-provider',
  signInProvider: '/identity/providers/:provider',
  paymentSettings: '/payments',
  paymentConnect: '/payments/connect',
  paymentPrices: '/payments/prices',
  paymentImport: '/payments/prices/import',
  paymentTax: '/payments/tax',
  organizationSettings: '/organizations',
  accounts: '/customers/accounts',
  customerOrganizations: '/customers/organizations',
  customerOrganization: '/customers/organizations/:organization',
  customerOrganizationMembers: '/customers/organizations/:organization/members',
  customerOrganizationCredits: '/customers/organizations/:organization/credits',
  customerOrganizationUsage: '/customers/organizations/:organization/usage',
  customerOrganizationLedger: '/customers/organizations/:organization/ledger',
  customerOrganizationActivity: '/customers/organizations/:organization/activity',
  salesSubscriptions: '/sales/subscriptions',
  salesPurchases: '/sales/purchases',
  salesCheckouts: '/sales/checkouts',
  products: '/products',
  productNew: '/products/new',
  product: '/products/:product',
  productPrices: '/products/:product/prices',
  productRevisions: '/products/:product/revisions',
  productPriceNew: '/products/:product/prices/new',
  productRevisionNew: '/products/:product/revisions/new',
  productEdit: '/products/:product/edit',
  productTranslation: '/products/:product/revisions/:revision/translations/:locale',
  groups: '/groups',
  groupNew: '/groups/new',
  group: '/groups/:group',
  markets: '/markets',
  marketNew: '/markets/new',
  market: '/markets/:market/edit',
  marketCoverage: '/markets/coverage',
  discounts: '/discounts',
  discountNew: '/discounts/new',
  discount: '/discounts/:discount',
  discountEdit: '/discounts/:discount/edit',
  discountCodeNew: '/discounts/:discount/codes/new',
  discountCode: '/discounts/:discount/codes/:code/edit',
  checkoutLinks: '/checkout-links',
  checkoutLinkNew: '/checkout-links/new',
  checkoutLinkEdit: '/checkout-links/:link/edit',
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
  earlyAccessRequests: '/growth/early-access',
  earlyAccessSettings: '/growth/early-access/settings',
  contactMessages: '/growth/contact',
  contactSettings: '/growth/contact/settings',
  productTranslations: '/products/:product/translations',
  roles: '/roles',
  projectRoles: '/roles/project',
  roleNew: '/roles/new',
  role: '/roles/:role',
  webhookEvents: '/payments/webhooks',
  billingSettings: '/payments/settings',
  emailSettings: '/emails',
  emailTemplates: '/emails/templates',
  emailTemplate: '/emails/templates/:type/:locale',
} as const;

// Where the API serves the console (apps/api, CONSOLE_ROUTE). On its own host (CONSOLE_HOST) the
// API also serves it at the root (#323): the router's basename is then empty (consoleBasename).
export const CONSOLE_BASENAME = '/console';
