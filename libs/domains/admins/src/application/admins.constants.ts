// Nest injection tokens of the admins domain's ports.
export const ADMIN_REPOSITORY = Symbol('ADMIN_REPOSITORY');
export const ADMIN_SESSION_REPOSITORY = Symbol('ADMIN_SESSION_REPOSITORY');
export const ADMIN_SETUP_STORE = Symbol('ADMIN_SETUP_STORE');
export const ADMIN_SIGN_IN_TOKEN_STORE = Symbol('ADMIN_SIGN_IN_TOKEN_STORE');
export const ADMIN_ROSTER = Symbol('ADMIN_ROSTER');
export const PRINCIPAL_ROSTER = Symbol('PRINCIPAL_ROSTER');
export const APPLICATION_GROUP_DIRECTORY = Symbol('APPLICATION_GROUP_DIRECTORY');
export const CURRENT_APPLICATION_GROUPING = Symbol('CURRENT_APPLICATION_GROUPING');
export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
export const SECRET_TOKENS = Symbol('SECRET_TOKENS');

const FIFTEEN_MINUTES_IN_SECONDS = 15 * 60;

// Sign-in and setup are reachable without a credential: their attempts are limited (ADR-015 § 4).
// The address is the TCP peer's, which behind a proxy may be shared: the per-email limit holds
// whatever the address.
export const ADMIN_RATE_LIMITS = {
  signInPerIp: { name: 'admins.sign-in.ip', limit: 30, windowSeconds: FIFTEEN_MINUTES_IN_SECONDS },
  signInPerEmail: {
    name: 'admins.sign-in.email',
    limit: 10,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  signInTokenPerIp: {
    name: 'admins.sign-in-token.ip',
    limit: 30,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
  setupPerIp: { name: 'admins.setup.ip', limit: 10, windowSeconds: FIFTEEN_MINUTES_IN_SECONDS },
  // A stolen session cannot guess the current password at will.
  passwordChangePerAdmin: {
    name: 'admins.password-change.admin',
    limit: 10,
    windowSeconds: FIFTEEN_MINUTES_IN_SECONDS,
  },
};
export const ADMIN_APPLICATION_DIRECTORY = Symbol('ADMIN_APPLICATION_DIRECTORY');
export const ADMIN_KEY_REPOSITORY = Symbol('ADMIN_KEY_REPOSITORY');
export const ADMIN_KEY_SECRETS = Symbol('ADMIN_KEY_SECRETS');
// `lastUsedAt` of an admin key is refreshed at most this often, as a runtime key's: authentication
// does not write on every call.
export const ADMIN_KEY_LAST_USED_REFRESH_MS = 5 * 60 * 1000;
