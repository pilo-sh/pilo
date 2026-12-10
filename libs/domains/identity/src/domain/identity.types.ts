import type {
  ACCESS_LEVELS,
  ACCOUNT_DELETION_BLOCKERS,
  OAUTH_PROVIDER_TYPES,
} from './identity.constants.js';

export type AccessLevel = (typeof ACCESS_LEVELS)[number];
export type AccountDeletionBlocker = (typeof ACCOUNT_DELETION_BLOCKERS)[number];

// An organization that blocks the deletion of an account, as another domain names it: `kind` is
// that domain's (PERSONAL, TEAM), and a PERSONAL organization has no name.
export interface BlockingOrganization {
  id: string;
  kind: string;
  name: string | null;
}

// Why an account cannot be deleted yet, and the organizations to settle first.
export interface AccountDeletionBlock {
  blocker: AccountDeletionBlocker;
  organizations: BlockingOrganization[];
}
// `password`, or the id of the OAuth provider the account signs in with.
export type SignInMethod = string;

// A provider identity an account signs in with (#424).
export interface ProviderIdentity {
  provider: OAuthProviderId;
  // The address the provider gave for this identity; null when it was linked before Pilo kept it.
  email: string | null;
  linkedAt: Date;
}

// How an account signs in (#424): with a password or not, and its provider identities, oldest
// first.
export interface SignInMethods {
  password: boolean;
  providers: ProviderIdentity[];
}
export type OAuthProviderType = (typeof OAUTH_PROVIDER_TYPES)[number];
// A built-in provider name (`github`), or the id the admin gave an OIDC provider (`okta`).
export type OAuthProviderId = string;

export interface AccountState {
  id: string;
  email: string;
  emailVerified: boolean;
  // The address a pending email change asks for, until its code is verified, a new change
  // replaces it or it is cancelled (#404); null otherwise.
  pendingEmail: string | null;
  firstName: string;
  avatarUrl: string | null;
  locale: string;
  access: AccessLevel;
  // When the address became verified; null before, or when it predates this field (#216).
  emailVerifiedAt: Date | null;
  lastSignedInAt: Date | null;
  // Suspended by an admin: no sign-in, no session, until reinstated.
  suspendedAt: Date | null;
  // Whether two-factor authentication is on (#432): every sign-in then needs a second step.
  twoFactor: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProfileChanges {
  firstName?: string;
  avatarUrl?: string | null;
  locale?: string;
}

export interface AttemptPolicy {
  scope: string;
  maxFailures: number;
  lockSeconds: number;
}

export interface AttemptCounterState {
  scope: string;
  subject: string;
  failures: number;
  lockedUntil: Date | null;
}

// Outcome of a failed attempt: either attempts are left, or the subject is now locked.
export type FailureOutcome =
  | { locked: false; remainingAttempts: number }
  | { locked: true; retryAfterSeconds: number };

// The two-factor authentication of an account (#432). Pending until a first code is proven
// (`enabledAt` null): it then protects nothing yet.
export interface TwoFactorEnrolment {
  accountId: string;
  // The TOTP secret, encrypted by the application layer (SecretCipher).
  encryptedSecret: string;
  enabledAt: Date | null;
  // The last time step a code was accepted for: a code is accepted once.
  lastUsedStep: number | null;
  // Keyed hashes of the recovery codes left.
  recoveryCodeHashes: string[];
}

// A sign-in whose first step was passed and that waits for its second one (#432).
export interface TwoFactorChallenge {
  // The digest of the pending token: the token itself is never stored.
  tokenHash: string;
  accountId: string;
  firstStep: string;
  // The codes tried with it and not accepted.
  failures: number;
  expiresAt: Date;
}

// What proves the second factor: a time-based code, or a recovery code.
export type SecondFactorProof = { code: string } | { recoveryCode: string };

// One attempt counted before it is checked (#432): `failures` counts it, as if it were wrong,
// until a success starts the count over. Refused while the subject is locked.
export type AttemptReservation =
  | { allowed: true; failures: number }
  | { allowed: false; retryAfterSeconds: number };

export interface IdentitySettingsState {
  signUpAccess: AccessLevel;
  // Where password reset links point to (the customer's front); null disables password reset.
  passwordResetUrlTemplate: string | null;
  updatedAt: Date | null;
}

export interface IdentitySettingsChanges {
  signUpAccess: AccessLevel;
  passwordResetUrlTemplate?: string | null;
}

// Non-secret options of some provider types.
export interface OAuthProviderOptions {
  // microsoft: Entra ID tenant (default `common`).
  tenantId?: string;
  // gitlab: URL of a self-hosted GitLab (default gitlab.com).
  issuer?: string;
  // oidc: OpenID Connect discovery document URL.
  discoveryUrl?: string;
  // oidc: requested scopes (default openid email profile).
  scopes?: string[];
  // apple: Apple Developer team id and key id, used to sign the client secret.
  teamId?: string;
  keyId?: string;
}

export interface OAuthProviderState {
  provider: OAuthProviderId;
  type: OAuthProviderType;
  // Shown on sign-in buttons; defaults to the provider type for built-in providers.
  displayName: string;
  clientId: string;
  // Secrets are encrypted by the application layer (SecretCipher): the domain never sees them.
  // Apple has no client secret: Pilo signs one with the encrypted private key.
  encryptedClientSecret: string | null;
  encryptedPrivateKey: string | null;
  // The caller's callback page registered at the provider (e.g. the BFF's /auth/callback).
  redirectUri: string;
  enabled: boolean;
  options: OAuthProviderOptions;
  updatedAt: Date;
}

export interface ConfigureOAuthProviderSettings {
  provider: OAuthProviderId;
  type: OAuthProviderType;
  displayName?: string;
  clientId: string;
  encryptedClientSecret: string | null;
  encryptedPrivateKey: string | null;
  redirectUri: string;
  enabled: boolean;
  options: OAuthProviderOptions;
  now: Date;
}

export interface IdentityModuleOptions {
  // Signs authentication data (AUTH_SECRET), injected at deployment.
  authSecret: string;
}
