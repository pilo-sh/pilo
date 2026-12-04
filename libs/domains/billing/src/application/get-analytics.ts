import { DAY_IN_MS } from '../domain/billing.constants.js';
import { ANALYTICS_MONTHS, ANALYTICS_PERIOD_DAYS } from './billing.constants.js';
import type {
  Analytics,
  AnalyticsBucket,
  AnalyticsPeriod,
  AnalyticsPoint,
  Clock,
  Money,
  RevenueBucketTotal,
  RevenueReader,
} from './billing.types.js';

// Admin analytics (#181, docs/BILLING.md § 5.8), computed from the revenue journal and the
// checkouts: a period up to now, the previous period of the same length, and a series by UTC
// day (by month over 12 months). Every amount stays in its own currency.
export class GetAnalytics {
  constructor(
    private readonly reader: RevenueReader,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(period: AnalyticsPeriod): Promise<Analytics> {
    const to = this.clock();
    const { from, previousFrom, bucket } = rangeOf(period, to);
    const [before, rows, paying, atRisk, checkouts] = await Promise.all([
      this.reader.revenueBefore(previousFrom),
      this.reader.revenueBuckets(previousFrom, to, bucket),
      this.reader.payingOrganizations(),
      this.reader.mrrAtRisk(),
      this.reader.checkoutTotals(previousFrom, from, to),
    ]);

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
    for (const start of bucketsOf(previousFrom, to, bucket)) {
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
      period,
      from,
      to,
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

// Bucket starts from `from` (included) up to `to` (included).
function bucketsOf(from: Date, to: Date, bucket: AnalyticsBucket): Date[] {
  const starts: Date[] = [];
  for (let start = from; start <= to;) {
    starts.push(start);
    start =
      bucket === 'day'
        ? new Date(start.getTime() + DAY_IN_MS)
        : new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  }
  return starts;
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
