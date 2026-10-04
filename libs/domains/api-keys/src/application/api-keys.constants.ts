export const API_KEY_REPOSITORY = Symbol('API_KEY_REPOSITORY');
export const API_KEY_SECRETS = Symbol('API_KEY_SECRETS');

// `lastUsedAt` is refreshed at most this often, so authentication does not write on every call.
export const LAST_USED_REFRESH_MS = 5 * 60 * 1000;
