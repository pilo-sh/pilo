// A stub of the two APIs the console calls, for its tests: the instance's admin API on the
// console's own origin, and the platform's contract (docs/CONSOLE_PLATFORM.md) at another.

export interface StubAnswer {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

// What a route answers instead of its own behaviour: an answer, or no answer at all.
export type StubFailure = StubAnswer | 'network';

export interface StubCall {
  method: string;
  // The address as the console asked it: a path for the instance, a full address for the platform.
  url: string;
  body: unknown;
  credentials: string | undefined;
  contentType: string | null;
}

export interface StubDeveloper {
  id: string;
  email: string;
  // Empty: the account signs in with GitHub or Google only.
  password: string;
  firstName: string;
  verified: boolean;
  blocked: boolean;
  // The code of the latest email.
  code: string;
  // The providers linked to the account.
  identities: { provider: string; email: string | null; linkedAt: string }[];
  // A new address waiting for its code (POST /account/email), or null.
  pendingEmail: string | null;
  // Whether a second factor protects the sign-in; the app's code it takes, and the recovery codes
  // still unused.
  twoFactor: boolean;
  totp: string;
  recoveryCodes: string[];
  // A two-factor setup started (POST /account/two-factor/setup), not yet enabled.
  twoFactorSetup: boolean;
}

export interface StubApplication {
  id: string;
  slug: string;
  name: string;
  // The developer who owns it; none for the instance's default application.
  owner: string | undefined;
  // Other developers, admins of it but not owners.
  admins: string[];
  // The workspace it belongs to: its owner's own one unless a test says otherwise.
  workspace: string;
}

export type StubWorkspaceRole = 'owner' | 'admin' | 'developer';

export interface StubMembership {
  developer: string;
  role: StubWorkspaceRole;
  joinedAt: string;
}

// An invitation waiting for its answer; `token` is the emailed link's.
export interface StubInvitation {
  id: string;
  token: string;
  email: string;
  role: StubWorkspaceRole;
  // The developer who sent it.
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}

// A workspace: each developer has their own, `ws_<developer id>`, which they own.
export interface StubWorkspace {
  id: string;
  slug: string;
  name: string;
  createdAt: string;
  members: StubMembership[];
  invitations: StubInvitation[];
}

// One of the instance's own admins: they sign in with a password, on the instance.
export interface StubAdmin {
  id: string;
  email: string;
  name: string;
  password: string;
}

// An admin API key of the stub's application (ADR-024), as the API lists it.
export interface StubAdminKey {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  usableScopes: string[];
  status: 'active' | 'expired' | 'revoked' | 'creator_removed';
  createdBy: { id: string; email: string; name: string } | null;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

// An event of the application's audit log, as the API lists it.
export interface StubAuditEvent {
  id: string;
  occurredAt: string;
  event: string;
  action: string;
  resource: string | null;
  result: 'success' | 'failure';
  status: number;
  requestId: string | null;
  requiredScope: string | null;
  actor: { credential: string; subject?: string; actor?: string; tokenId?: string } | null;
  details: Record<string, unknown>;
}

// Who the instance's session belongs to.
export interface StubPrincipal {
  id: string;
  email: string;
  name: string;
  developer: boolean;
}

// A catalog price, as the stub's catalog lists it (amounts in minor units).
export interface StubCatalogPrice {
  id: string;
  market: string | null;
  type: 'recurring' | 'one_time';
  amount: number;
  currency: string;
  interval: 'month' | 'year' | null;
  intervalCount: number;
  active: boolean;
}

export interface StubCatalogProduct {
  id: string;
  key: string;
  name: string;
  active: boolean;
  prices: StubCatalogPrice[];
}

export interface StubPriceMapping {
  catalogPriceId: string;
  providerConfigurationId: string;
  externalPriceId: string;
  origin: 'CREATED' | 'MANUAL';
  taxBehavior: 'unspecified' | 'exclusive' | 'inclusive' | null;
  createdAt: string;
}

// A price in the provider's own catalog (docs/BILLING.md § 5.14), as the import lists it.
export interface StubProviderPrice {
  externalPriceId: string;
  type: 'recurring' | 'one_time';
  amount: number | null;
  currency: string;
  interval: 'day' | 'week' | 'month' | 'year' | null;
  intervalCount: number;
  active: boolean;
  taxBehavior: 'unspecified' | 'exclusive' | 'inclusive';
  // Why the catalog cannot say it (TIERED…): set by the test, null when it can.
  reason: string | null;
}

export interface StubProviderProduct {
  externalProductId: string;
  name: string;
  active: boolean;
  prices: StubProviderPrice[];
}

// One product's prices in an import's body, as the stub reads it.
export interface StubImportSelection {
  externalProductId?: unknown;
  prices?: { externalPriceId?: unknown }[];
}

// The instance's payments with a connected provider (docs/BILLING.md § 5.12, § 5.13).
export interface StubBilling {
  products: StubCatalogProduct[];
  mappings: StubPriceMapping[];
  taxHandling: 'none' | 'provider_tax' | 'merchant_of_record';
  priceTaxBehavior: 'exclusive' | 'inclusive' | null;
  // What the provider says about tax on the account, and what it lacks.
  providerTax: 'READY' | 'NOT_CONFIGURED' | 'UNKNOWN';
  missing: string[];
  defaultTaxCode: string | null;
  taxCodes: Record<string, string>;
  // The webhook address the provider holds (#459); absent: an endpoint the API does not know.
  webhookUrl?: string | null;
  // Catalog prices whose publication fails, with the error code.
  publishFailures: Record<string, string>;
  // The provider's own products, newest first, and the prices whose import fails (code, and
  // the catalog's reason for CATALOG_ENTRY_REFUSED).
  providerProducts: StubProviderProduct[];
  importFailures: Record<string, { code: string; reason?: string }>;
  // The provider's webhook events, newest first (the inbox, #469); absent: none.
  webhookEvents?: StubWebhookEvent[];
}

export interface StubWebhookEvent {
  id: string;
  externalEventId: string;
  type: string;
  status: 'RECEIVED' | 'PROCESSED' | 'IGNORED' | 'FAILED';
  attempts: number;
  lastError: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface BackendsOptions {
  // Null: a self-hosted instance. Otherwise an operated one, in cloud mode.
  platformUrl?: string | null;
  developers?: Partial<StubDeveloper>[];
  applications?: Partial<StubApplication>[];
  // Workspaces besides each developer's own.
  workspaces?: Partial<StubWorkspace>[];
  // The developer the platform's session belongs to, by email.
  platformSession?: string;
  // Whom the instance's session belongs to, by email: an admin of a self-hosted instance, or a
  // developer of an operated one.
  instanceSession?: string;
  // Seconds before a new sign-up code may be asked.
  retryAfter?: number;
}

export interface Backends {
  platformUrl: string | null;
  calls: StubCall[];
  developers: StubDeveloper[];
  applications: StubApplication[];
  workspaces: StubWorkspace[];
  // Set by a test that opens the payments pages: a provider is then connected.
  billing: StubBilling | null;
  // The application's admin keys and audit log, newest first.
  adminKeys: StubAdminKey[];
  auditEvents: StubAuditEvent[];
  // The application's organizations (the customers pages), with their logos (ADR-026).
  organizations: StubOrganization[];
  // The application's accounts (the customers pages), with their photos (ADR-027).
  accounts: StubAccount[];
  admins: StubAdmin[];
  // The developer signed in to the platform.
  platformSession: StubDeveloper | null;
  instanceSession: StubPrincipal | null;
  // The one-time tokens the platform answered and the instance has not exchanged.
  tokens: Map<string, string>;
  // The password reset links emailed, by token: the developer's id, until the link is used.
  resetLinks: Map<string, string>;
  // The providers the platform signs in with; none unless a test turns them on.
  oauthProviders: string[];
  // A sign-in waiting for its second factor (the platform's __Secure-pilo-2fa cookie), and the
  // wrong codes it took.
  twoFactorPending: StubDeveloper | null;
  twoFactorMisses: number;
  // How many invitations were sent, for their ids and tokens.
  invitationCount: number;
  // Makes a route (`POST /sign-in`, `GET /v1/admin/me`) fail, a number of times or always.
  fail(route: string, failure: StubFailure, times?: number): void;
  // The calls made to a route.
  callsTo(route: string): StubCall[];
  fetch: typeof fetch;
}

export interface StubOrganization {
  id: string;
  kind: 'PERSONAL' | 'TEAM';
  name: string | null;
  ownerEmail: string | null;
  logoUrl: string | null;
}

export interface StubAccount {
  id: string;
  email: string;
  firstName: string;
  avatarUrl: string | null;
}
