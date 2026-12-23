import type {
  BuiltInProviderType,
  OAuthProviderField,
  SessionLifetimeField,
  OAuthProviderType,
  SignUpAccess,
} from './identity.types';

// libs/domains/identity, identity-admin.controller.ts.
export const IDENTITY_API = {
  settings: '/v1/admin/identity/settings',
  providers: '/v1/admin/identity/oauth-providers',
} as const;

export const IDENTITY_QUERY_KEYS = {
  settings: ['identity', 'settings'],
  providers: ['identity', 'oauth-providers'],
} as const;

// The access a new account may get, in the design's order.
export const SIGN_UP_ACCESSES: readonly SignUpAccess[] = ['GRANTED', 'WAITLIST'];

// The reset page's address holds the reset token where `{token}` is.
export const RESET_TOKEN_PLACEHOLDER = '{token}';
export const RESET_URL_PLACEHOLDER = 'https://app.example.com/reset-password?token={token}';
export const RESET_URL_PROTOCOLS: readonly string[] = ['http:', 'https:'];

// The bounds of the session lifetimes (libs/domains/identity, session-lifetime.ts).
export const SESSION_LIFETIME_MAX_DAYS = 365;
export const SESSION_EXTEND_AFTER_MAX_HOURS = 168;
export const HOURS_PER_DAY = 24;
export const SESSION_LIFETIME_FIELDS: readonly SessionLifetimeField[] = [
  'idleDays',
  'maxDays',
  'extendAfterHours',
];

// The built-in sign-in services, each once under its own id. OIDC providers are listed apart.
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

// The fields each service's sheet shows beyond the common ones (configureOAuthProviderSchema).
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

// The API's rules for a provider (identity.constants.ts), checked before sending so the sheet
// points at the field: the API only says the request is invalid.
export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;
export const RESERVED_PROVIDER_IDS: readonly string[] = [...BUILT_IN_PROVIDERS, 'password'];
export const PROVIDER_LABEL_MAX_LENGTH = 60;
export const PROVIDER_CLIENT_ID_MAX_LENGTH = 255;
export const PROVIDER_SECRET_MAX_LENGTH = 1024;
export const APPLE_PRIVATE_KEY_MAX_LENGTH = 4096;
export const PROVIDER_URL_MAX_LENGTH = 500;
export const APPLE_ID_PATTERN = /^[A-Z0-9]{10}$/;
export const APPLE_ID_LENGTH = 10;
export const MICROSOFT_TENANT_PATTERN = /^[A-Za-z0-9.-]{1,100}$/;
export const OIDC_SCOPE_PATTERN = /^[\x21\x23-\x5B\x5D-\x7E]{1,100}$/;
export const OIDC_MAX_SCOPES = 20;
export const DEFAULT_OIDC_SCOPES: readonly string[] = ['openid', 'email', 'profile'];
// What the API uses when Microsoft's tenant or GitLab's address is left empty.
export const MICROSOFT_DEFAULT_TENANT = 'common';
export const GITLAB_DEFAULT_ISSUER = 'https://gitlab.com';
export const REDIRECT_PROTOCOLS: readonly string[] = ['https:', 'http:'];
export const HTTPS_ONLY: readonly string[] = ['https:'];

// Keys that add a typed scope beside Enter.
export const SCOPE_SEPARATOR_KEYS: readonly string[] = [' ', ','];
