import type { Database, DatabaseTransaction } from '@pilo/database';
import type { ProviderLinkOwner } from '../application/identity.types.js';
import type {
  AccessLevel,
  AuthenticationMethod,
  SessionLifetimes,
} from '../domain/identity.types.js';
import type { authTwoFactors, authUsers, oauthProviders } from './identity.schema.js';
import type { createBetterAuth } from './better-auth.js';

export type OAuthProviderRow = typeof oauthProviders.$inferSelect;

export type AuthUserRow = typeof authUsers.$inferSelect;

export type AuthTwoFactorRow = typeof authTwoFactors.$inferSelect;

export type BetterAuthInstance = ReturnType<typeof createBetterAuth>;

// Builds a Better Auth instance for some providers, ready to use (the registry's).
export type BetterAuthFactory = (
  db: Database,
  dependencies: BetterAuthDependencies,
  configuration: OAuthProvidersConfiguration,
) => Promise<BetterAuthInstance>;

// One application's Better Auth instance in the registry, with the providers it was built with.
export interface BuiltBetterAuth {
  fingerprint: string;
  builtAt: number;
  auth: BetterAuthInstance;
}

export interface BetterAuthDependencies {
  secret: string;
  generateId: (model: string) => string;
  // Called by Better Auth whenever a verification code must be delivered.
  sendVerificationCode: (email: string, code: string) => Promise<void>;
  // Called by Better Auth with the code of an email change, for the new address (#404).
  sendEmailChangeCode: (accountId: string, newEmail: string, code: string) => Promise<void>;
  // Called by Better Auth when a password reset was requested for an existing account.
  sendPasswordReset: (email: string, token: string) => Promise<void>;
  // Access given to an account created through OAuth: granted when invited, otherwise the
  // instance setting.
  // emailVerified: whether the provider vouched for the address (#497).
  signUpAccess: (email: string, emailVerified: boolean) => Promise<AccessLevel>;
  // Called once a password reset changed the account's password (#219).
  passwordChanged: (accountId: string) => Promise<void>;
  // Called once a sign-in with a provider linked it to an existing account (#219).
  signInMethodLinked: (accountId: string, providerId: string) => Promise<void>;
  // The application's session lifetimes, read when a session is born (ADR-028 § 5).
  sessionLifetimes: () => Promise<SessionLifetimes>;
}

// The columns Pilo adds to Better Auth's sessions (ADR-028 § 3), as Better Auth reads them.
export interface StoredSessionAssurance {
  authenticatedAt?: Date | string | null;
  authenticationMethods?: string | null;
  twoFactorAt?: Date | string | null;
}

// What Better Auth hands its `validateUserInfo` gate: the identity it is about to admit, and how.
export interface ProviderUserInfo {
  user: Record<string, unknown>;
  source: { method: string; action: string; oauth?: { providerId: string } | undefined };
}

// What a provider callback is completed for (OAUTH_FLOW).
export interface OAuthFlow {
  // The session and the account linking a provider (#424); null for a sign-in.
  link: ProviderLinkOwner | null;
  // The address the provider gave, once Better Auth read it.
  providerEmail?: string | null;
}

// The gate of session creation (SESSION_GATE, #432). An account with two-factor authentication on
// gets a session only where its second factor was just proven.
export interface SessionGate {
  // How the call in progress proved who the person is (ADR-028 § 3): recorded on the session.
  methods?: AuthenticationMethod[];
  // The account whose second factor was proven by the call in progress.
  secondFactorProvenFor?: string;
  // Set by the gate when it refused a session: the account that needs its second step.
  refusedFor?: string;
}

// What a stored OAuth state was started for: a link by its owner, or a sign-in (null).
export interface OAuthStateIntent {
  link: ProviderLinkOwner | null;
}

// Better Auth configuration of one built-in OAuth provider (secrets decrypted, in memory only).
export interface SocialProviderOptions {
  clientId: string;
  clientSecret: string;
  redirectURI: string;
  tenantId?: string;
  disableProfilePhoto?: boolean;
  issuer?: string;
}

// Better Auth generic OAuth configuration of one OIDC provider.
export interface GenericProviderOptions {
  providerId: string;
  name: string;
  discoveryUrl: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
  redirectURI: string;
  pkce: boolean;
}

export interface OAuthProvidersConfiguration {
  social: Record<string, SocialProviderOptions>;
  generic: GenericProviderOptions[];
}

// Better Auth database adapters, as seen by withHashedSessionTokens: a factory, and calls naming a
// model with optional where clauses, data and update.
// oxlint-disable-next-line typescript/no-explicit-any
export type AdapterFactory = (...args: any[]) => object;

export interface AdapterWhere {
  field: string;
  value: unknown;
  [key: string]: unknown;
}

export interface AdapterCall {
  model: string;
  where?: AdapterWhere[];
  data?: Record<string, unknown>;
  update?: Record<string, unknown>;
  [key: string]: unknown;
}

export type BetterAuthLogLevel = 'debug' | 'info' | 'success' | 'warn' | 'error';

// What identity tells the application's endpoints (ADR-018), written in the transaction of the
// change: `session.revoked` (ADR-028 § 6).
export interface IdentityOutboundEvent {
  type: string;
  data: Record<string, unknown>;
  occurredAt: Date;
}

export interface IdentityEventWriter {
  record(tx: DatabaseTransaction, events: IdentityOutboundEvent[]): Promise<void>;
}
