import { ApiError } from '@/lib/api';
import { API_KEY_SCOPE_GROUPS, DAY_MS, HOUR_MS, MINUTE_MS } from './api-keys.constants';
import type { ApiKey, ApiKeyExpiry, ApiKeyState } from './api-keys.types';

// Whether the API still accepts a key: revoked first, then past its expiry.
export function apiKeyState(key: ApiKey, now = new Date()): ApiKeyState {
  if (key.revokedAt !== null) return 'revoked';
  return key.expiresAt !== null && new Date(key.expiresAt) <= now ? 'expired' : 'active';
}

// The expiry a new key is sent with: none, a number of days from now, or the end of the chosen
// day in the admin's time zone. Undefined when there is none or the date is not chosen yet.
export function apiKeyExpiresAt(
  expiry: ApiKeyExpiry,
  date: string,
  now = new Date(),
): string | undefined {
  if (expiry === 'never') return undefined;
  if (expiry === 'date') return date ? new Date(`${date}T23:59:59`).toISOString() : undefined;
  return new Date(now.getTime() + Number(expiry) * DAY_MS).toISOString();
}

// Tomorrow, in the admin's time zone, as a date field takes it: the earliest expiry date.
export function tomorrow(now = new Date()): string {
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

// A day, short (« 9 Oct »), with its year when not this year's.
export function shortDay(at: Date, locale: string, now = new Date()): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(at);
}

// When a key was last used: minutes or hours ago within the day, the date before.
export function usedAgo(lastUsedAt: string, locale: string, now = new Date()): string {
  const at = new Date(lastUsedAt);
  const ago = now.getTime() - at.getTime();
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  if (ago < HOUR_MS) return relative.format(-Math.max(1, Math.round(ago / MINUTE_MS)), 'minute');
  return at.toDateString() === now.toDateString()
    ? relative.format(-Math.round(ago / HOUR_MS), 'hour')
    : shortDay(at, locale, now);
}

// A refusal found before calling the API, read like the API's own (errors.invalid, the fields).
export function invalidRequest(fields: string[]): ApiError {
  return new ApiError({ status: 400, code: 'INVALID_REQUEST', fields });
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

// The scopes a key holds that the picker does not offer (data scopes, ADR-014): an edit keeps them
// as they are, since the scopes sent replace the whole list.
export function unofferedScopes(scopes: readonly string[]): string[] {
  const offered = new Set(API_KEY_SCOPE_GROUPS.flatMap((group) => group.scopes));
  return scopes.filter((scope) => !offered.has(scope));
}

// Whether two lists hold the same scopes, whatever their order.
export function sameScopes(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((scope) => b.includes(scope));
}
