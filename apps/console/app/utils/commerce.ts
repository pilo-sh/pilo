import type {
  CatalogGroupSummary,
  CatalogOffer,
  CatalogPrice,
  CommerceSheetMode,
  CustomerSubscription,
  OrganizationCommerce,
  StatusTone,
} from '~/console.types';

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

// The offers a sheet offers, by name: active ones with an active price of the kind it sells
// (recurring to subscribe or change, one-time to record a purchase).
export function sellableOffers(
  offers: readonly CatalogOffer[],
  mode: CommerceSheetMode,
): CatalogOffer[] {
  const type = mode === 'purchase' ? 'one_time' : 'recurring';
  return offers
    .filter(
      (offer) => offer.active && offer.prices.some((price) => price.active && price.type === type),
    )
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

// An offer's active prices of that kind: the default market's first, then by market and cadence.
export function sellablePrices(
  offer: CatalogOffer | undefined,
  mode: CommerceSheetMode,
): CatalogPrice[] {
  const type = mode === 'purchase' ? 'one_time' : 'recurring';
  return (offer?.prices ?? [])
    .filter((price) => price.active && price.type === type)
    .toSorted(
      (a, b) =>
        (a.market === null ? 0 : 1) - (b.market === null ? 0 : 1) ||
        (a.market ?? '').localeCompare(b.market ?? '') ||
        cadenceRank(a) - cadenceRank(b),
    );
}

// The subscription or purchase already holding a single-offer group the offer belongs to: the
// organization changes it instead (GROUP_ALREADY_ACTIVE). Undefined when there is none.
export function groupHolder(
  offer: CatalogOffer | undefined,
  groups: readonly CatalogGroupSummary[],
  offers: readonly CatalogOffer[],
  commerce: OrganizationCommerce,
): { group: string; holder: string; subscription: CustomerSubscription | undefined } | undefined {
  const group = groups.find((one) => one.key === offer?.group);
  if (!offer || group?.selection !== 'SINGLE') {
    return undefined;
  }
  const inGroup = (key: string) => offers.find((one) => one.key === key)?.group === group.key;
  const subscription = commerce.subscriptions.find(
    (one) => one.status !== 'ended' && inGroup(one.offer.key),
  );
  const purchase = commerce.purchases.find(
    (one) => one.status === 'completed' && inGroup(one.offer.key),
  );
  const holder = subscription?.offer.name ?? purchase?.offer.name;
  return holder ? { group: group.name, holder, subscription } : undefined;
}
