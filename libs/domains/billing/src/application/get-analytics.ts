import { DAY_IN_MS } from '../domain/billing.constants.js';
import { AnalyticsRangeError } from '../domain/errors.js';
import {
  ANALYTICS_DAY_INTERVAL_MAX_DAYS,
  ANALYTICS_DEFAULT_PERIOD,
  ANALYTICS_MAX_BUCKETS,
  ANALYTICS_MAX_RANGE_DAYS,
  ANALYTICS_MONTHS,
  ANALYTICS_PERIOD_DAYS,
} from './billing.constants.js';
import type {
  Analytics,
  AnalyticsBucket,
  AnalyticsPeriod,
  AnalyticsPoint,
  AnalyticsRange,
  AnalyticsRequest,
  CatalogProducts,
  Clock,
  Money,
  RevenueBucketTotal,
  RevenueReader,
} from './billing.types.js';

// Admin analytics (#181, docs/BILLING.md § 5.8), computed from the revenue journal and the
// checkouts: a period up to now or a range of UTC dates (#543), the previous period of the same
// length, and a series by UTC day, ISO week or month. Optionally limited to some products. Every
// amount stays in its own currency.
export class GetAnalytics {
  constructor(
    private readonly reader: RevenueReader,
    private readonly products: Pick<CatalogProducts, 'priceIds'>,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(request: AnalyticsRequest = {}): Promise<Analytics> {
    const now = this.clock();
    const range = requestedRange(request, now);
    const { from, previousFrom, bucket } = range;
    const to = range.to;
    const productIds = [...new Set(request.productIds ?? [])];
    const prices = productIds.length > 0 ? await this.products.priceIds(productIds) : null;
    // The journal is read by day, then gathered into the buckets: a range's first and last ones
    // may be partial.
    const [before, days, paying, atRisk, checkouts] = await Promise.all([
      this.reader.revenueBefore(previousFrom, prices),
      this.reader.revenueBuckets(previousFrom, to, 'day', prices),
      this.reader.payingOrganizations(prices),
      this.reader.mrrAtRisk(prices),
      this.reader.checkoutTotals(previousFrom, from, to, prices),
    ]);
    const starts = bucketsOf(previousFrom, from, to, bucket);
    for (const row of days) {
      row.bucket = bucketOf(starts, row.bucket);
    }
    const rows = days;

    // Running MRR and active subscriptions, from the journal before the previous period.
    const mrr = new Totals();
    let active = 0;
    for (const total of before) {
      mrr.add(total.currency, total.mrrChange);
      active += activeChange(total.kind, total.count);
    }
    const byBucket = new Map<number, RevenueBucketTotal[]>();
    for (const row of rows) {
      byBucket.set(row.bucket.getTime(), [...(byBucket.get(row.bucket.getTime()) ?? []), row]);
    }

    const sums = { current: new PeriodSums(), previous: new PeriodSums() };
    let mrrAtFrom = mrr.list();
    let activeAtFrom = active;
    const series: AnalyticsPoint[] = [];
    for (const start of starts) {
      if (start.getTime() === from.getTime()) {
        mrrAtFrom = mrr.list();
        activeAtFrom = active;
      }
      const inCurrent = start >= from;
      const sum = inCurrent ? sums.current : sums.previous;
      const revenue = new Totals();
      let started = 0;
      let churned = 0;
      for (const row of byBucket.get(start.getTime()) ?? []) {
        mrr.add(row.currency, row.mrrChange);
        active += activeChange(row.kind, row.count);
        revenue.add(row.currency, row.collected);
        sum.add(row);
        started += row.kind === 'SUBSCRIPTION_STARTED' ? row.count : 0;
        churned += row.kind === 'SUBSCRIPTION_ENDED' ? row.count : 0;
      }
      if (inCurrent) {
        series.push({
          start,
          mrr: mrr.list(),
          activeSubscriptions: active,
          revenue: revenue.list(),
          newSubscriptions: started,
          churnedSubscriptions: churned,
        });
      }
    }
    const mrrNow = mrr.list();
    const activeAtPreviousFrom = before.reduce(
      (count, total) => count + activeChange(total.kind, total.count),
      0,
    );

    const checkout = (current: boolean) => {
      const of = checkouts.filter((total) => total.current === current);
      const started = of.reduce((count, total) => count + total.count, 0);
      const paid = of
        .filter((total) => total.status === 'PAID')
        .reduce((count, total) => count + total.count, 0);
      const notCollected = new Totals();
      for (const total of of.filter((one) => one.status === 'EXPIRED')) {
        notCollected.add(total.currency, total.amount);
      }
      return { started, paid, conversion: ratio(paid, started), notCollected: notCollected.list() };
    };
    const checkoutsNow = checkout(true);
    const checkoutsBefore = checkout(false);

    const riskByCurrency = new Map(atRisk.map((money) => [money.currency, money.amount]));
    const payingByCurrency = new Map(paying.map((one) => [one.currency, one.count]));
    const currencies = [
      ...new Set([
        ...before.map((total) => total.currency),
        ...rows.map((row) => row.currency),
        ...checkouts.map((total) => total.currency),
      ]),
    ].toSorted();

    return {
      period: request.period ?? (request.from === undefined ? ANALYTICS_DEFAULT_PERIOD : null),
      productIds,
      from,
      to: range.end,
      previousFrom,
      bucket,
      currencies,
      mrr: { current: mrrNow, previous: mrrAtFrom },
      committedMrr: mrrNow.map(({ currency, amount }) => ({
        currency,
        amount: amount - (riskByCurrency.get(currency) ?? 0),
      })),
      arpu: mrrNow.flatMap(({ currency, amount }) => {
        const organizations = payingByCurrency.get(currency) ?? 0;
        return organizations > 0 ? [{ currency, amount: Math.round(amount / organizations) }] : [];
      }),
      revenue: { current: sums.current.revenue.list(), previous: sums.previous.revenue.list() },
      mrrMovement: sums.current.movement(),
      activeSubscriptions: { current: active, previous: activeAtFrom },
      newSubscriptions: { current: sums.current.started, previous: sums.previous.started },
      canceledSubscriptions: { current: sums.current.canceled, previous: sums.previous.canceled },
      churnedSubscriptions: { current: sums.current.churned, previous: sums.previous.churned },
      churnRate: {
        current: ratio(sums.current.churned, activeAtFrom),
        previous: ratio(sums.previous.churned, activeAtPreviousFrom),
      },
      trialsStarted: { current: sums.current.trialsStarted, previous: sums.previous.trialsStarted },
      trialConversions: {
        current: sums.current.trialsConverted,
        previous: sums.previous.trialsConverted,
      },
      trialConversionRate: {
        current: ratio(
          sums.current.trialsConverted,
          sums.current.trialsConverted + sums.current.trialsEnded,
        ),
        previous: ratio(
          sums.previous.trialsConverted,
          sums.previous.trialsConverted + sums.previous.trialsEnded,
        ),
      },
      checkoutsStarted: { current: checkoutsNow.started, previous: checkoutsBefore.started },
      checkoutsPaid: { current: checkoutsNow.paid, previous: checkoutsBefore.paid },
      checkoutConversion: {
        current: checkoutsNow.conversion,
        previous: checkoutsBefore.conversion,
      },
      notCollected: { current: checkoutsNow.notCollected, previous: checkoutsBefore.notCollected },
      series,
    };
  }
}

// The range a request reads: a period up to now, or the custom range it names.
function requestedRange(request: AnalyticsRequest, now: Date): AnalyticsRange {
  const custom = request.from !== undefined || request.to !== undefined;
  if (!custom) {
    const range = rangeOf(request.period ?? ANALYTICS_DEFAULT_PERIOD, now);
    // Read up to now, included.
    const to = new Date(now.getTime() + 1);
    return { ...range, bucket: request.interval ?? range.bucket, to, end: now };
  }
  if (request.period !== undefined) {
    throw new AnalyticsRangeError(
      'PERIOD_CONFLICT',
      'Give either a period or a range (from and to), not both',
    );
  }
  return customRange(request.from, request.to, request.interval, now);
}

// A range of UTC dates, both included (#543), and the previous range of as many days just before.
// Its end is today's current time when it reaches today.
export function customRange(
  fromDate: string | undefined,
  toDate: string | undefined,
  interval: AnalyticsBucket | undefined,
  now: Date,
): AnalyticsRange {
  if (fromDate === undefined || toDate === undefined) {
    throw new AnalyticsRangeError('RANGE_INVALID', 'A range needs both from and to');
  }
  const from = new Date(`${fromDate}T00:00:00.000Z`);
  const last = new Date(`${toDate}T00:00:00.000Z`);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (from > last) {
    throw new AnalyticsRangeError('RANGE_INVALID', 'from must be on or before to');
  }
  if (last.getTime() > today) {
    throw new AnalyticsRangeError('RANGE_INVALID', 'to may not be after today (UTC)');
  }
  const days = (last.getTime() - from.getTime()) / DAY_IN_MS + 1;
  if (days > ANALYTICS_MAX_RANGE_DAYS) {
    throw new AnalyticsRangeError(
      'RANGE_TOO_LONG',
      `A range covers at most ${ANALYTICS_MAX_RANGE_DAYS} days`,
    );
  }
  const bucket = interval ?? (days <= ANALYTICS_DAY_INTERVAL_MAX_DAYS ? 'day' : 'month');
  const to = new Date(last.getTime() + DAY_IN_MS);
  const previousFrom = new Date(from.getTime() - days * DAY_IN_MS);
  // Both the range and the previous one are read in these buckets.
  if (bucketsOf(previousFrom, from, to, bucket).length > 2 * ANALYTICS_MAX_BUCKETS) {
    throw new AnalyticsRangeError(
      'INTERVAL_TOO_FINE',
      `A range holds at most ${ANALYTICS_MAX_BUCKETS} buckets: choose a longer interval`,
    );
  }
  return { from, to, previousFrom, bucket, end: to > now ? now : to };
}

// The period up to `to`: whole UTC days (today, 7, 30 or 90 days) or 12 whole UTC months, and
// the previous period of the same length just before.
export function rangeOf(
  period: AnalyticsPeriod,
  to: Date,
): { from: Date; previousFrom: Date; bucket: AnalyticsBucket } {
  if (period === '12m') {
    const from = new Date(
      Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - (ANALYTICS_MONTHS - 1), 1),
    );
    const previousFrom = new Date(
      Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - ANALYTICS_MONTHS, 1),
    );
    return { from, previousFrom, bucket: 'month' };
  }
  const days = ANALYTICS_PERIOD_DAYS[period];
  const today = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  const from = new Date(today - (days - 1) * DAY_IN_MS);
  return { from, previousFrom: new Date(from.getTime() - days * DAY_IN_MS), bucket: 'day' };
}

// Bucket starts from `previousFrom` up to `to` (excluded): each UTC day, Monday or first of the
// month, plus `from` where the current period starts. The first bucket of each period may be
// partial.
function bucketsOf(previousFrom: Date, from: Date, to: Date, bucket: AnalyticsBucket): Date[] {
  const starts: Date[] = [];
  for (let start = previousFrom; start < to;) {
    starts.push(start);
    const next = nextBoundary(start, bucket);
    start = start < from && next > from ? from : next;
  }
  return starts;
}

function nextBoundary(date: Date, bucket: AnalyticsBucket): Date {
  if (bucket === 'month') {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
  }
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  // Days to the next Monday (getUTCDay: 0 is Sunday).
  const days = bucket === 'day' ? 1 : (8 - new Date(day).getUTCDay()) % 7 || 7;
  return new Date(day + days * DAY_IN_MS);
}

// The start of the bucket a day falls in: the last start on or before it.
function bucketOf(starts: Date[], day: Date): Date {
  let found = starts[0]!;
  for (const start of starts) {
    if (start > day) {
      break;
    }
    found = start;
  }
  return found;
}

function activeChange(kind: RevenueBucketTotal['kind'], count: number): number {
  if (kind === 'SUBSCRIPTION_STARTED') {
    return count;
  }
  return kind === 'SUBSCRIPTION_ENDED' ? -count : 0;
}

function ratio(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

// Amounts per currency.
class Totals {
  private readonly amounts = new Map<string, number>();

  add(currency: string, amount: number): void {
    this.amounts.set(currency, (this.amounts.get(currency) ?? 0) + amount);
  }

  list(): Money[] {
    return [...this.amounts.entries()]
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([currency, amount]) => ({ currency, amount }));
  }
}

// What a period adds up from the journal.
class PeriodSums {
  readonly revenue = new Totals();
  private readonly newMrr = new Totals();
  private readonly expansion = new Totals();
  private readonly contraction = new Totals();
  private readonly churnedMrr = new Totals();
  started = 0;
  canceled = 0;
  churned = 0;
  trialsStarted = 0;
  trialsConverted = 0;
  trialsEnded = 0;

  add(row: RevenueBucketTotal): void {
    this.revenue.add(row.currency, row.collected);
    if (row.kind === 'SUBSCRIPTION_STARTED') {
      this.started += row.count;
      this.newMrr.add(row.currency, row.mrrUp);
    } else if (row.kind === 'SUBSCRIPTION_CHANGED') {
      this.expansion.add(row.currency, row.mrrUp);
      this.contraction.add(row.currency, row.mrrDown);
    } else if (row.kind === 'SUBSCRIPTION_CANCELED') {
      this.canceled += row.count;
    } else if (row.kind === 'SUBSCRIPTION_ENDED') {
      this.churned += row.count;
      this.churnedMrr.add(row.currency, row.mrrDown);
    } else if (row.kind === 'TRIAL_STARTED') {
      this.trialsStarted += row.count;
    } else if (row.kind === 'TRIAL_CONVERTED') {
      this.trialsConverted += row.count;
    } else if (row.kind === 'TRIAL_ENDED') {
      this.trialsEnded += row.count;
    }
  }

  movement(): Analytics['mrrMovement'] {
    const net = new Totals();
    for (const { currency, amount } of this.newMrr.list()) net.add(currency, amount);
    for (const { currency, amount } of this.expansion.list()) net.add(currency, amount);
    for (const { currency, amount } of this.contraction.list()) net.add(currency, -amount);
    for (const { currency, amount } of this.churnedMrr.list()) net.add(currency, -amount);
    return {
      new: this.newMrr.list(),
      expansion: this.expansion.list(),
      contraction: this.contraction.list(),
      churned: this.churnedMrr.list(),
      net: net.list(),
    };
  }
}
