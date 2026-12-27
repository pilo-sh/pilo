import type { ConsoleLocale, Translate } from '@/i18n/i18n.types';
import { ApiError } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import {
  CREDIT_DIGITS,
  DAY_MS,
  HOUR_MS,
  MINUTE_MS,
  PASSWORD_METHOD,
  PROVIDER_NAMES,
  RELATIVE_DAYS,
  USAGE_FALLBACK_DAYS,
} from './customers.constants';
import type {
  CatalogGroup,
  CatalogProduct,
  CatalogPrice,
  CommerceSheetMode,
  CustomerSubscription,
  EntitlementValue,
  GroupHolder,
  MoneyAmount,
  OrganizationCommerce,
  OrganizationRef,
  SubscriptionCancellation,
  SubscriptionStateKey,
  UsageSpan,
} from './customers.types';

// An organization's title: its name, or its owner's email for a personal one.
export function organizationTitle(t: Translate, one: OrganizationRef): string {
  return one.name ?? one.ownerEmail ?? t('customerOrganizations.personal');
}

// Under the title: « Personal » when the title is the owner's email, otherwise the owner; an
// ownerless organization says so.
export function organizationSubtitle(t: Translate, one: OrganizationRef): string {
  if (one.name === null && one.ownerEmail !== null) return t('customerOrganizations.personal');
  return one.ownerEmail ?? t('customerOrganizations.noOwner');
}

// A sign-in method as read: « Password », or the provider's name from its id (« Google »).
export function signInMethodLabel(t: Translate, method: string): string {
  if (method === PASSWORD_METHOD) return t('customers.accounts.methods.password');
  const known = PROVIDER_NAMES[method];
  if (known) return known;
  return method
    .split(/[-_]/)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(' ');
}

// When something last happened: « 5 min ago », « 3 hours ago », « 2 days ago » within a week,
// the day before.
export function agoLabel(locale: ConsoleLocale, at: string, now = new Date()): string {
  const ago = Math.max(0, now.getTime() - new Date(at).getTime());
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (ago < HOUR_MS) return relative.format(-Math.max(1, Math.round(ago / MINUTE_MS)), 'minute');
  if (ago < DAY_MS) return relative.format(-Math.round(ago / HOUR_MS), 'hour');
  if (ago < RELATIVE_DAYS * DAY_MS) return relative.format(-Math.round(ago / DAY_MS), 'day');
  return shortDay(locale, at, now);
}

// A payment provider's name from its id: « Stripe », « Paddle ».
export function providerName(provider: string): string {
  return PROVIDER_NAMES[provider] ?? `${provider.charAt(0).toUpperCase()}${provider.slice(1)}`;
}

// « Product × 3 » for more than one.
export function productName(t: Translate, product: { name: string }, quantity: number): string {
  return quantity > 1
    ? t('organizationCommerce.quantity', { name: product.name, quantity })
    : product.name;
}

// A price as read in a sentence: « €19.00 / month », « €190.00 every 2 years », « €49.00 once ».
export function priceLabel(t: Translate, locale: ConsoleLocale, price: CatalogPrice): string {
  const amount = formatMoney(locale, price.amount, price.currency);
  if (price.type === 'one_time' || !price.interval) return t('payments.prices.once', { amount });
  return price.intervalCount > 1
    ? t(`payments.prices.every.${price.interval}`, { amount, count: price.intervalCount })
    : t(`payments.prices.per.${price.interval}`, { amount });
}

// A period, « 1 Nov – 1 Dec 2026 », its year once.
export function periodLabel(locale: ConsoleLocale, start: string, end: string | null): string {
  const format = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return end ? format.formatRange(new Date(start), new Date(end)) : format.format(new Date(start));
}

// « 14 Dec » this year, « 1 Dec 2027 » another year.
export function shortDay(locale: ConsoleLocale, at: string, now = new Date()): string {
  const day = new Date(at);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(day);
}

// « French (fr) », or the code when the browser has no name for it.
export function languageName(locale: ConsoleLocale, code: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(code);
    return name && name !== code
      ? `${name.charAt(0).toUpperCase()}${name.slice(1)} (${code})`
      : code;
  } catch {
    return code;
  }
}

// Credits, with their decimals; signed for a ledger movement.
export function formatCredits(locale: ConsoleLocale, value: number, signed = false): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: CREDIT_DIGITS,
    ...(signed ? { signDisplay: 'exceptZero' as const } : {}),
  }).format(value);
}

// A subscription's state: active, ending on a date (cancelled at period end), or ended.
export function subscriptionState(subscription: CustomerSubscription): SubscriptionStateKey {
  if (subscription.status === 'ended') return 'ended';
  return subscription.endsAt ? 'ends' : 'active';
}

// Whether an admin may still cancel it: the console's own subscriptions, not ended nor ending.
// A subscription the console resumes (#520): its own (a provider's goes through the customer
// portal), set to end at its period's end and not ended yet.
export function resumable(subscription: CustomerSubscription): boolean {
  return (
    subscription.management === 'AUTONOMOUS' &&
    subscription.status === 'canceled' &&
    subscription.endsAt !== null
  );
}

export function cancellable(subscription: CustomerSubscription): boolean {
  return (
    subscription.management === 'AUTONOMOUS' &&
    subscription.status !== 'ended' &&
    !subscription.endsAt
  );
}

// An entitlement's value as read: yes or no, unlimited, or the number.
export function entitlementValue(
  t: Translate,
  locale: ConsoleLocale,
  value: EntitlementValue,
): string {
  if (value === 'unlimited') return t('organizationCommerce.unlimited');
  if (typeof value === 'boolean')
    return t(value ? 'organizationCommerce.yes' : 'organizationCommerce.no');
  return formatNumber(locale, value);
}

function priceType(mode: CommerceSheetMode): CatalogPrice['type'] {
  return mode === 'purchase' ? 'one_time' : 'recurring';
}

// One time first, then monthly, then yearly.
function cadenceRank(price: CatalogPrice): number {
  return price.interval === 'year' ? 2 : price.interval ? 1 : 0;
}

// The products a sheet products, by name: active ones with an active price of the kind it sells
// (recurring to subscribe or change, one-time to record a purchase).
export function sellableProducts(
  products: readonly CatalogProduct[],
  mode: CommerceSheetMode,
): CatalogProduct[] {
  const type = priceType(mode);
  return products
    .filter((product) => product.active && product.prices.some((p) => p.active && p.type === type))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

// A product's active prices of that kind: the default market's first, then by market and cadence.
export function sellablePrices(
  product: CatalogProduct | undefined,
  mode: CommerceSheetMode,
): CatalogPrice[] {
  const type = priceType(mode);
  return (product?.prices ?? [])
    .filter((price) => price.active && price.type === type)
    .toSorted(
      (a, b) =>
        (a.market === null ? 0 : 1) - (b.market === null ? 0 : 1) ||
        (a.market ?? '').localeCompare(b.market ?? '') ||
        cadenceRank(a) - cadenceRank(b),
    );
}

// The subscription or purchase already holding a single-product group the product belongs to: the
// organization changes it instead (GROUP_ALREADY_ACTIVE). Undefined when there is none.
export function groupHolder(
  product: CatalogProduct | undefined,
  groups: readonly CatalogGroup[],
  products: readonly CatalogProduct[],
  commerce: OrganizationCommerce,
): GroupHolder | undefined {
  const group = groups.find((one) => one.key === product?.group);
  if (!product || group?.selection !== 'SINGLE') return undefined;
  const inGroup = (key: string) => products.find((one) => one.key === key)?.group === group.key;
  const subscription = commerce.subscriptions.find(
    (one) => one.status !== 'ended' && inGroup(one.product.key),
  );
  const purchase = commerce.purchases.find(
    (one) => one.status === 'completed' && inGroup(one.product.key),
  );
  const holder = subscription?.product.name ?? purchase?.product.name;
  return holder ? { group: group.name, holder, subscription } : undefined;
}

// The end of a chosen day (yyyy-mm-dd) in the admin's time zone.
export function endOfDay(day: string): Date {
  return new Date(`${day}T23:59:59`);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

// Tomorrow as yyyy-mm-dd: a date field's earliest day.
export function tomorrow(now = new Date()): string {
  const day = new Date(now);
  day.setDate(day.getDate() + 1);
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

// Whether a read failed because no organization has this id: the page says so instead of its tabs.
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

// Amounts in several currencies, « €23.00 + $10.00 »; null when there is none.
export function moneyList(locale: ConsoleLocale, amounts: readonly MoneyAmount[]): string | null {
  const shown = amounts.filter((one) => one.amount !== 0);
  if (!shown.length) return null;
  return shown.map((one) => formatMoney(locale, one.amount, one.currency)).join(' + ');
}

// The end of a subscription's free trial while it still runs, else null.
export function runningTrialEnd(subscription: CustomerSubscription): string | null {
  const end = subscription.trialEndsAt;
  return end && new Date(end).getTime() > Date.now() ? end : null;
}

// The span the usage tab totals (#534): the organization's credit period, or the last days when it
// has none.
export function usageSpan(period: { start: string; end: string } | null, now: number): UsageSpan {
  return period
    ? { from: period.start, to: period.end, fallback: false }
    : {
        from: new Date(now - USAGE_FALLBACK_DAYS * DAY_MS).toISOString(),
        to: new Date(now).toISOString(),
        fallback: true,
      };
}

// A cancellation's reason in words, then the customer's comment; null when it said nothing (#533).
export function cancellationLabel(
  t: Translate,
  cancellation: SubscriptionCancellation | null | undefined,
): string | null {
  if (!cancellation) return null;
  const parts = [
    cancellation.reason
      ? t(`organizationCommerce.cancellationReasons.${cancellation.reason}`)
      : undefined,
    cancellation.comment ? `« ${cancellation.comment} »` : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}
