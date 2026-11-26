import type { CustomerSubscription, StatusTone } from '~/console.types';

// When an organization was opened: the time today, « yesterday », a short day before.
export function openedWhen(
  openedAt: string,
  locale: string,
  words: { today: (time: string) => string; yesterday: string },
  now = new Date(),
): string {
  const at = new Date(openedAt);
  if (at.toDateString() === now.toDateString()) {
    return words.today(new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(at));
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  return at.toDateString() === yesterday.toDateString()
    ? words.yesterday
    : shortDay(at, locale, now);
}

// A period, « 1 Nov – 1 Dec 2026 », its year once.
export function periodLabel(start: string, end: string | null, locale: string): string {
  const format = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return end ? format.formatRange(new Date(start), new Date(end)) : format.format(new Date(start));
}

// A subscription's state: active, ending on a date (cancelled at period end), or ended.
export function subscriptionState(subscription: CustomerSubscription): {
  tone: StatusTone;
  key: 'active' | 'ends' | 'ended';
} {
  if (subscription.status === 'ended') {
    return { tone: 'neutral', key: 'ended' };
  }
  return subscription.endsAt
    ? { tone: 'warning', key: 'ends' }
    : { tone: 'success', key: 'active' };
}

// Whether an admin may still cancel it: the console's own subscriptions, not ended nor already
// ending.
export const cancellable = (subscription: CustomerSubscription) =>
  subscription.management === 'AUTONOMOUS' &&
  subscription.status !== 'ended' &&
  !subscription.endsAt;

// An entitlement's value as read: yes or no, unlimited, or the number.
export function entitlementValue(
  value: boolean | number | 'unlimited',
  locale: string,
  words: { yes: string; no: string; unlimited: string },
): string {
  if (value === 'unlimited') {
    return words.unlimited;
  }
  if (typeof value === 'boolean') {
    return value ? words.yes : words.no;
  }
  return new Intl.NumberFormat(locale).format(value);
}
