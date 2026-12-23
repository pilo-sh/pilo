// The access a new account gets: at once, or after an admin lets it in.
export type SignUpAccess = 'GRANTED' | 'WAITLIST';

// The instance's sign-in settings, as GET /v1/admin/identity/settings answers. No reset page:
// « Forgot password » is off.
export interface IdentitySettings {
  signUpAccess: SignUpAccess;
  passwordResetUrlTemplate: string | null;
  sessions: SessionLifetimes;
  updatedAt: string | null;
}

// The body of PUT /v1/admin/identity/settings: the reset page or the session lifetimes omitted keep
// them, a null reset page turns it off.
export interface IdentitySettingsInput {
  signUpAccess: SignUpAccess;
  passwordResetUrlTemplate?: string | null;
  sessions?: SessionLifetimes;
}

// How long a session lasts (ADR-028 § 5): ended after `idleDays` without use, or `maxDays` after it
// opened whatever its use (null: no such limit). Use pushes its end further every
// `extendAfterHours`.
export interface SessionLifetimes {
  idleDays: number;
  maxDays: number | null;
  extendAfterHours: number;
}

export type SessionLifetimeField = keyof SessionLifetimes;

// The lifetimes as typed: an empty maximum is no limit.
export type SessionLifetimesForm = Record<SessionLifetimeField, string>;

// The typed lifetimes read: the values the API takes, or the fields out of their bounds.
export type SessionLifetimesReading =
  | { ok: true; lifetimes: SessionLifetimes }
  | { ok: false; fields: SessionLifetimeField[] };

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

// A built-in sign-in service: its id is its type, and the instance has it once.
export type BuiltInProviderType = Exclude<OAuthProviderType, 'oidc'>;

// A sign-in provider, as GET /v1/admin/identity/oauth-providers answers: its secrets are never
// read, only whether they are stored.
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

// The fields a provider's sheet may show beyond the client id, the return address, the label and
// whether it is offered.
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

// A provider's sheet, the same for every service: the fields its service does not use stay empty.
// Secrets start empty: typed, they replace the stored one.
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

// The body of PUT /v1/admin/identity/oauth-providers/:provider: only the fields of its type.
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

// A row of the sign-in methods list: a built-in service, set up or not.
export interface SignInMethodRow {
  type: BuiltInProviderType;
  name: string;
  provider: OAuthProvider | undefined;
}

// What a sign-in method row says on its right: set up and on or off, always on, or not set up.
export type MethodState = 'enabled' | 'disabled' | 'alwaysOn' | 'notSetUp';
