import type { ConsoleLocale } from '@/i18n/i18n.types';

// Dates, numbers and amounts in the admin's language: Intl only, never by hand.

export function formatDate(locale: ConsoleLocale, value: string | Date | null | undefined): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(value));
}

// A calendar day (YYYY-MM-DD) as the API counts it, in UTC: never shifted by the admin's zone.
export function formatDay(locale: ConsoleLocale, day: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

export function formatDateTime(
  locale: ConsoleLocale,
  value: string | Date | null | undefined,
): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

export function formatNumber(locale: ConsoleLocale, value: number): string {
  return new Intl.NumberFormat(locale).format(value);
}

// An amount in the currency's minor unit (cents), as the API stores it.
export function formatMoney(locale: ConsoleLocale, amount: number, currency: string): string {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(amount / 10 ** digits);
}
