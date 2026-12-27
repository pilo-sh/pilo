import { routePath } from '@/app/routes';
import type { TrendKind } from '@/components/patterns/patterns.types';
import type { ConsoleLocale, Translate } from '@/i18n/i18n.types';
import { formatMoney, formatNumber } from '@/lib/format';
import type { QueryParams } from '@/lib/api.types';
import {
  ANALYTICS_INTERVALS,
  ANALYTICS_PERIODS,
  DAY_PATTERN,
  DEFAULT_PERIOD,
  FROM_PARAM,
  INTERVAL_PARAM,
  METRIC_IDS,
  METRIC_ROUTES,
  OVERVIEW_ACTIONS,
  PERCENT_DIGITS,
  PERIOD_PARAM,
  PRODUCT_PARAM,
  READY_WHEN,
  SPARK_MIN_POINTS,
  TO_PARAM,
  WEBHOOK_EVENTS_PAGE,
} from './overview.constants';
import type {
  Analytics,
  AnalyticsPeriod,
  AnalyticsPoint,
  AnalyticsQuery,
  ApiKey,
  AttentionItem,
  Change,
  Comparison,
  Direction,
  Figure,
  MetricId,
  MetricLine,
  MetricView,
  Money,
  OverviewAction,
  OverviewSources,
  ReadyStep,
  SetupItem,
} from './overview.types';

// The overview's rules: which steps, items and figures the sources give. A block whose source the
// admin cannot read is left out, never guessed.

function set(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.length > 0;
}

// An API key still accepted: neither revoked nor expired.
export function activeKey(key: ApiKey, now: Date): boolean {
  return key.revokedAt === null && (key.expiresAt === null || new Date(key.expiresAt) > now);
}

function active(list: { active: boolean }[]): number {
  return list.filter((one) => one.active).length;
}

function defined<T>(list: (T | undefined | false)[]): T[] {
  return list.filter((one): one is T => one !== undefined && one !== false);
}

// A new application's five steps, in order.
export function readySteps(sources: OverviewSources, now = new Date()): ReadyStep[] {
  const { email, identity, products, provider, apiKeys } = sources;
  return defined<ReadyStep>([
    email && {
      id: 'emails',
      done: email.configured,
      optional: false,
      action: OVERVIEW_ACTIONS.emails,
    },
    identity && {
      id: 'signIn',
      done: set(identity.passwordResetUrlTemplate),
      optional: false,
      action: OVERVIEW_ACTIONS.signIn,
    },
    products && {
      id: 'product',
      done: products.length > 0,
      optional: false,
      action: OVERVIEW_ACTIONS.product,
    },
    provider && {
      id: 'payments',
      done: provider.configured,
      optional: true,
      action: OVERVIEW_ACTIONS.payments,
    },
    apiKeys && {
      id: 'apiKey',
      done: apiKeys.some((key) => activeKey(key, now)),
      optional: false,
      action: OVERVIEW_ACTIONS.apiKey,
    },
  ]);
}

// Ready once the product is wired and can sell (READY_WHEN).
export function applicationReady(steps: ReadyStep[]): boolean {
  return steps.every((step) => step.done || !READY_WHEN.includes(step.id));
}

// What fails first (red), then what stays to configure (amber).
export function attentionItems(sources: OverviewSources): AttentionItem[] {
  const { failedWebhooks, subscriptions, email, identity } = sources;
  return defined<AttentionItem>([
    failedWebhooks !== undefined &&
      failedWebhooks.length > 0 && {
        id: 'webhooks',
        tone: 'danger',
        count: failedWebhooks.length,
        action: OVERVIEW_ACTIONS.webhooks,
      },
    subscriptions !== undefined &&
      subscriptions.past_due > 0 && {
        id: 'pastDue',
        tone: 'danger',
        count: subscriptions.past_due,
        action: OVERVIEW_ACTIONS.pastDue,
      },
    email !== undefined &&
      !email.configured && { id: 'emails', tone: 'warning', action: OVERVIEW_ACTIONS.emails },
    identity !== undefined &&
      !set(identity.passwordResetUrlTemplate) && {
        id: 'passwordReset',
        tone: 'warning',
        action: OVERVIEW_ACTIONS.signIn,
      },
  ]);
}

// A running application's setup, each item where the console sets it.
export function setupItems(sources: OverviewSources): SetupItem[] {
  const { email, identity, provider, billing, organizations, projects, products } = sources;
  return defined<SetupItem>([
    email && { id: 'emails', done: email.configured, place: 'emails' },
    identity && {
      id: 'passwordReset',
      done: set(identity.passwordResetUrlTemplate),
      place: 'signIn',
    },
    provider && { id: 'payments', done: provider.configured, place: 'payments' },
    billing && {
      id: 'checkoutPages',
      done: set(billing.successUrlTemplate) && set(billing.cancelUrlTemplate),
      place: 'payments',
    },
    billing && { id: 'portalPage', done: set(billing.portalReturnUrlTemplate), place: 'payments' },
    organizations && {
      id: 'organizationInvitation',
      done: set(organizations.invitationUrlTemplate),
      place: 'organizations',
    },
    projects && {
      id: 'projectInvitation',
      done: set(projects.invitationUrlTemplate),
      place: 'organizations',
    },
    products && { id: 'firstProduct', done: products.length > 0, place: 'products' },
  ]);
}

// The catalog's figures and the keys still accepted.
export function catalogFigures(sources: OverviewSources, now = new Date()): Figure[] {
  const { products, groups, markets, meters, apiKeys } = sources;
  return defined<Figure>([
    products && {
      id: 'products',
      value: products.length,
      caption: { key: 'counts.active', params: { count: active(products) } },
      route: 'products',
    },
    groups && { id: 'groups', value: groups.length, route: 'groups' },
    markets && {
      id: 'markets',
      value: markets.length,
      caption: { key: 'counts.active', params: { count: active(markets) } },
      route: 'markets',
    },
    meters && {
      id: 'meters',
      value: meters.length,
      caption: { key: 'counts.active', params: { count: active(meters) } },
      route: 'meters',
    },
    apiKeys && {
      id: 'apiKeys',
      value: apiKeys.filter((key) => activeKey(key, now)).length,
      caption: { key: 'figures.apiKeysCaption' },
      route: 'apiKeys',
    },
  ]);
}

// Where an action's button leads; none for a write the admin's role does not allow.
export function actionHref(action: OverviewAction, canWrite: boolean): string | undefined {
  return action.write && !canWrite ? undefined : routePath(action.route);
}

// An attention item's count as shown: the webhook inbox answers one page, and a full page may hide
// more failures.
export function shownCount(item: AttentionItem): string | number {
  const count = item.count ?? 1;
  return item.id === 'webhooks' && count >= WEBHOOK_EVENTS_PAGE ? `${WEBHOOK_EVENTS_PAGE}+` : count;
}

// The analytics' rules: periods, changes and the tiles. Amounts are never summed across currencies.

// The period the address asks for, or the default one.
export function periodOf(asked: string | null): AnalyticsPeriod {
  return ANALYTICS_PERIODS.find((period) => period === asked) ?? DEFAULT_PERIOD;
}

// What the address asks the analytics for: a range of days when it holds both bounds, else a
// period; then the buckets' size and a product, when set.
export function analyticsQueryOf(params: URLSearchParams): AnalyticsQuery {
  const from = params.get(FROM_PARAM) ?? '';
  const to = params.get(TO_PARAM) ?? '';
  const asked = params.get(INTERVAL_PARAM);
  const extra = {
    interval: ANALYTICS_INTERVALS.find((interval) => interval === asked) ?? null,
    productId: params.get(PRODUCT_PARAM) ?? '',
  };
  return DAY_PATTERN.test(from) && DAY_PATTERN.test(to)
    ? { period: null, from, to, ...extra }
    : { period: periodOf(params.get(PERIOD_PARAM)), ...extra };
}

// The analytics read's query: the period or the two days, never both; what is unset is left out.
export function analyticsParams(query: AnalyticsQuery): QueryParams {
  return {
    ...(query.period === null ? { from: query.from, to: query.to } : { period: query.period }),
    ...(query.interval ? { interval: query.interval } : {}),
    ...(query.productId ? { productIds: query.productId } : {}),
  };
}

// The relative change against the previous period, none when the previous value is zero or
// unknown. The tone says whether the move is good news for this figure.
export function changeOf(
  current: number | null,
  previous: number | null,
  direction: Direction = 'higherIsBetter',
): Change {
  if (current === null || previous === null || previous === 0) {
    return { ratio: null, tone: 'neutral' };
  }
  const ratio = (current - previous) / Math.abs(previous);
  if (ratio === 0) return { ratio, trend: 'flat', tone: 'neutral' };
  const up = ratio > 0;
  const good = direction === 'higherIsBetter' ? up : !up;
  return { ratio, trend: up ? 'up' : 'down', tone: good ? 'positive' : 'negative' };
}

export function amountIn(list: readonly Money[], currency: string | undefined): number {
  return list.find((money) => money.currency === currency)?.amount ?? 0;
}

// The currencies a money figure has, in the instance's order. With none, the instance's first
// currency at zero, or no currency at all when the instance never sold.
export function currenciesOf(lists: readonly (readonly Money[])[], currencies: string[]): string[] {
  const used = new Set(lists.flatMap((list) => list.map((money) => money.currency)));
  const ordered = [
    ...currencies.filter((currency) => used.has(currency)),
    ...[...used].filter((currency) => !currencies.includes(currency)),
  ];
  if (ordered.length > 0) return ordered;
  return currencies[0] === undefined ? [] : [currencies[0]];
}

// A period that holds nothing to show: no currency ever sold, no subscription, no checkout.
export function withoutSales(analytics: Analytics): boolean {
  const { currencies, activeSubscriptions, newSubscriptions, checkoutsStarted } = analytics;
  return (
    currencies.length === 0 &&
    activeSubscriptions.current === 0 &&
    activeSubscriptions.previous === 0 &&
    newSubscriptions.current === 0 &&
    checkoutsStarted.current === 0 &&
    checkoutsStarted.previous === 0
  );
}

export function formatPercent(locale: ConsoleLocale, ratio: number, signed = false): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: PERCENT_DIGITS,
    ...(signed ? { signDisplay: 'exceptZero' as const } : {}),
  }).format(ratio);
}

// An amount in its currency, or a dash when the instance has no currency yet.
export function formatAmount(
  locale: ConsoleLocale,
  amount: number,
  currency: string | undefined,
): string {
  return currency === undefined ? '—' : formatMoney(locale, amount, currency);
}

// Each currency of a money figure: its amount and its change.
function moneyLines(
  locale: ConsoleLocale,
  figure: Comparison<Money[]>,
  currencies: string[],
): MetricLine[] {
  const shown = currenciesOf([figure.current, figure.previous], currencies);
  if (shown.length === 0) return [{ key: 'none', value: '—', change: changeOf(null, null) }];
  return shown.map((currency) => {
    const current = amountIn(figure.current, currency);
    return {
      key: currency,
      value: formatMoney(locale, current, currency),
      change: changeOf(current, amountIn(figure.previous, currency)),
    };
  });
}

function countLine(locale: ConsoleLocale, figure: Comparison<number>): MetricLine[] {
  return [
    {
      key: 'count',
      value: formatNumber(locale, figure.current),
      change: changeOf(figure.current, figure.previous),
    },
  ];
}

function rateLine(
  locale: ConsoleLocale,
  figure: Comparison<number | null>,
  direction: Direction,
): MetricLine[] {
  return [
    {
      key: 'rate',
      value: figure.current === null ? '—' : formatPercent(locale, figure.current),
      change: changeOf(figure.current, figure.previous, direction),
    },
  ];
}

// The trend over the series, money in the instance's first currency. None for one point, or for a figure the series does not carry.
function sparkOf(
  series: AnalyticsPoint[],
  kind: TrendKind,
  values: (point: AnalyticsPoint) => number,
  currency?: string,
): MetricView['spark'] {
  if (series.length < SPARK_MIN_POINTS) return undefined;
  return {
    points: series.map((point) => ({ at: point.start, value: values(point) })),
    kind,
    ...(currency === undefined ? {} : { currency }),
  };
}

// The KPI tiles of a period, in METRIC_IDS order.
export function metricViews(
  analytics: Analytics,
  locale: ConsoleLocale,
  t: Translate,
): MetricView[] {
  const { currencies, series } = analytics;
  const first = currencies[0];
  const views: Record<MetricId, Omit<MetricView, 'id' | 'route'>> = {
    mrr: {
      lines: moneyLines(locale, analytics.mrr, currencies),
      caption: t('analytics.captions.mrr'),
      spark: sparkOf(series, 'line', (point) => amountIn(point.mrr, first), first),
    },
    revenue: {
      lines: moneyLines(locale, analytics.revenue, currencies),
      caption: t('analytics.captions.revenue'),
      spark: sparkOf(series, 'bar', (point) => amountIn(point.revenue, first), first),
    },
    activeSubscriptions: {
      lines: countLine(locale, analytics.activeSubscriptions),
      caption: t('analytics.captions.activeSubscriptions'),
      spark: sparkOf(series, 'line', (point) => point.activeSubscriptions),
    },
    newSubscriptions: {
      lines: countLine(locale, analytics.newSubscriptions),
      caption: t('analytics.captions.newSubscriptions', analytics.canceledSubscriptions.current, {
        count: formatNumber(locale, analytics.canceledSubscriptions.current),
      }),
      spark: sparkOf(series, 'bar', (point) => point.newSubscriptions),
    },
    churnRate: {
      lines: rateLine(locale, analytics.churnRate, 'lowerIsBetter'),
      caption: t('analytics.captions.churnRate', analytics.churnedSubscriptions.current, {
        count: formatNumber(locale, analytics.churnedSubscriptions.current),
      }),
    },
    checkoutConversion: {
      lines: rateLine(locale, analytics.checkoutConversion, 'higherIsBetter'),
      caption: t('analytics.captions.checkoutConversion'),
    },
    trialConversion: {
      lines: rateLine(locale, analytics.trialConversionRate, 'higherIsBetter'),
    },
  };
  return METRIC_IDS.map((id) => {
    const view: MetricView = Object.assign({ id }, views[id]);
    const route = METRIC_ROUTES[id];
    if (route) view.route = route;
    return view;
  });
}

// Whether the trials line has anything to say: a trial begun or settled in either period.
export function withTrials(analytics: Analytics): boolean {
  const { trialsStarted, trialConversions } = analytics;
  return (
    trialsStarted.current +
      trialsStarted.previous +
      trialConversions.current +
      trialConversions.previous >
    0
  );
}

// The period's days in UTC, the year shown only when the range crosses one (« 2 nov. – 1 déc. »).
// `to` is excluded: a range of days ends at the next midnight, which is not one of its days.
export function formatRange(locale: ConsoleLocale, from: string, to: string): string {
  const start = new Date(from);
  const end = new Date(new Date(to).getTime() - 1);
  const format = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(start.getUTCFullYear() === end.getUTCFullYear() ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
  return format.formatRange(start, end);
}

// The previous period ends where the current one starts.
export function previousRange(locale: ConsoleLocale, analytics: Analytics): string {
  return formatRange(locale, analytics.previousFrom, analytics.from);
}
