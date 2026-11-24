import { DAY_MS } from '~/console.constants';
import type { ApiKeyExpiry, ApiKeyState, InstanceApiKey } from '~/console.types';

// Whether the API still accepts a key: revoked first, then past its expiry.
export function apiKeyState(key: InstanceApiKey, now = new Date()): ApiKeyState {
  if (key.revokedAt !== null) {
    return 'revoked';
  }
  return key.expiresAt !== null && new Date(key.expiresAt) <= now ? 'expired' : 'active';
}

// The expiry a new key is sent with: none, a number of days from now, or the end of the chosen
// day in the admin's time zone. Undefined when there is none or the date is not chosen yet.
export function apiKeyExpiresAt(
  expiry: ApiKeyExpiry,
  date: string,
  now = new Date(),
): string | undefined {
  if (expiry === 'never') {
    return undefined;
  }
  if (expiry === 'date') {
    return date ? new Date(`${date}T23:59:59`).toISOString() : undefined;
  }
  return new Date(now.getTime() + Number(expiry) * DAY_MS).toISOString();
}
