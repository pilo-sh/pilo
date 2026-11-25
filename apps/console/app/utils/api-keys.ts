import { DAY_MS, HOUR_MS, MINUTE_MS, USAGE_REPORT_SCOPE } from '~/console.constants';
import type { ApiKeyExpiry, ApiKeyState, InstanceApiKey, SourceKey } from '~/console.types';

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
  if (ago < HOUR_MS) {
    return relative.format(-Math.max(1, Math.round(ago / MINUTE_MS)), 'minute');
  }
  return at.toDateString() === now.toDateString()
    ? relative.format(-Math.round(ago / HOUR_MS), 'hour')
    : shortDay(at, locale, now);
}

// The keys a source reports with, as listed (unknown when the key is no longer listed).
export function sourceKeys(
  credentials: readonly string[],
  keys: readonly InstanceApiKey[],
  now = new Date(),
): SourceKey[] {
  return credentials.map((id) => {
    const key = keys.find((one) => one.id === id);
    return { id, key, state: key ? apiKeyState(key, now) : 'unknown' };
  });
}

// The keys a source may link: active, allowed to report usage, and not reporting for any source.
export function linkableKeys(
  keys: readonly InstanceApiKey[],
  linked: ReadonlySet<string>,
  now = new Date(),
): InstanceApiKey[] {
  return keys.filter(
    (key) =>
      apiKeyState(key, now) === 'active' &&
      key.scopes.includes(USAGE_REPORT_SCOPE) &&
      !linked.has(key.id),
  );
}
