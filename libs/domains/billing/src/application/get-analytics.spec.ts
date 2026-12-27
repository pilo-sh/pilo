import { describe, expect, it } from 'vitest';
import { AnalyticsRangeError } from '../domain/errors.js';
import { customRange, GetAnalytics, rangeOf } from './get-analytics.js';
import type {
  CheckoutTotal,
  Money,
  RevenueBucketTotal,
  RevenueReader,
  RevenueTotal,
} from './billing.types.js';

const now = new Date('2026-12-10T15:00:00.000Z');
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const noProducts = { priceIds: async () => [] };

// Hand-made journal totals, as the database aggregates them.
class FakeReader implements RevenueReader {
  before: RevenueTotal[] = [];
  buckets: RevenueBucketTotal[] = [];
  paying: { currency: string; count: number }[] = [];
  risk: Money[] = [];
  checkouts: CheckoutTotal[] = [];

  async revenueBefore() {
    return this.before;
  }

  async revenueBuckets() {
    return this.buckets;
  }

  async payingOrganizations() {
    return this.paying;
  }

  async mrrAtRisk() {
    return this.risk;
  }

  async checkoutTotals() {
    return this.checkouts;
  }

  async organizationMrr() {
    return [];
  }

  async organizationRevenue() {
    return [];
  }

  async rankOrganizations() {
    return [];
  }
}

const row = (
  bucket: string,
  kind: RevenueBucketTotal['kind'],
  fields: Partial<RevenueBucketTotal> = {},
): RevenueBucketTotal => ({
  bucket: day(bucket),
  kind,
  currency: 'EUR',
  count: 1,
  collected: 0,
  mrrChange: 0,
  mrrUp: 0,
  mrrDown: 0,
  ...fields,
});

describe('rangeOf', () => {
  it('reads whole UTC days or months up to now, after a previous period of the same length', () => {
    expect(rangeOf('today', now)).toEqual({
      from: day('2026-12-10'),
      previousFrom: day('2026-12-09'),
      bucket: 'day',
    });
    expect(rangeOf('7d', now)).toEqual({
      from: day('2026-12-04'),
      previousFrom: day('2026-11-27'),
      bucket: 'day',
    });
    expect(rangeOf('12m', now)).toEqual({
      from: day('2026-01-01'),
      previousFrom: day('2025-01-01'),
      bucket: 'month',
    });
  });
});

describe('GetAnalytics', () => {
  it('computes MRR, movements, churn and revenue per currency, against the previous period', async () => {
    const reader = new FakeReader();
    // Before the previous period: two EUR subscriptions (2 900 each) and one USD (1 000).
    reader.before = [
      { kind: 'SUBSCRIPTION_STARTED', currency: 'EUR', count: 2, mrrChange: 5800 },
      { kind: 'SUBSCRIPTION_STARTED', currency: 'USD', count: 1, mrrChange: 1000 },
    ];
    reader.buckets = [
      // Previous period (from 2026-11-27): a purchase.
      row('2026-11-30', 'PURCHASE_PAID', { collected: 2000 }),
      // Current period (from 2026-12-04).
      row('2026-12-05', 'SUBSCRIPTION_STARTED', { collected: 2900, mrrChange: 2900, mrrUp: 2900 }),
      row('2026-12-06', 'SUBSCRIPTION_CHANGED', {
        count: 2,
        mrrChange: 5000,
        mrrUp: 7000,
        mrrDown: 2000,
      }),
      row('2026-12-07', 'SUBSCRIPTION_PAID', { collected: 2900 }),
      row('2026-12-08', 'SUBSCRIPTION_CANCELED'),
      row('2026-12-09', 'SUBSCRIPTION_ENDED', { mrrChange: -2900, mrrDown: 2900 }),
    ];
    reader.paying = [
      { currency: 'EUR', count: 2 },
      { currency: 'USD', count: 1 },
    ];
    reader.risk = [{ currency: 'EUR', amount: 2900 }];
    reader.checkouts = [
      { current: true, status: 'PAID', currency: 'EUR', count: 1, amount: 2900 },
      { current: true, status: 'EXPIRED', currency: 'EUR', count: 1, amount: 9900 },
      { current: true, status: 'PENDING', currency: 'EUR', count: 2, amount: 5800 },
      { current: false, status: 'PAID', currency: 'EUR', count: 1, amount: 2000 },
    ];

    const analytics = await new GetAnalytics(reader, noProducts, () => now).execute({
      period: '7d',
    });

    expect(analytics).toMatchObject({
      period: '7d',
      from: day('2026-12-04'),
      to: now,
      previousFrom: day('2026-11-27'),
      bucket: 'day',
      currencies: ['EUR', 'USD'],
      mrr: {
        current: [
          { currency: 'EUR', amount: 10_800 },
          { currency: 'USD', amount: 1000 },
        ],
        previous: [
          { currency: 'EUR', amount: 5800 },
          { currency: 'USD', amount: 1000 },
        ],
      },
      committedMrr: [
        { currency: 'EUR', amount: 7900 },
        { currency: 'USD', amount: 1000 },
      ],
      arpu: [
        { currency: 'EUR', amount: 5400 },
        { currency: 'USD', amount: 1000 },
      ],
      revenue: {
        current: [{ currency: 'EUR', amount: 5800 }],
        previous: [{ currency: 'EUR', amount: 2000 }],
      },
      mrrMovement: {
        new: [{ currency: 'EUR', amount: 2900 }],
        expansion: [{ currency: 'EUR', amount: 7000 }],
        contraction: [{ currency: 'EUR', amount: 2000 }],
        churned: [{ currency: 'EUR', amount: 2900 }],
        net: [{ currency: 'EUR', amount: 5000 }],
      },
      activeSubscriptions: { current: 3, previous: 3 },
      newSubscriptions: { current: 1, previous: 0 },
      canceledSubscriptions: { current: 1, previous: 0 },
      churnedSubscriptions: { current: 1, previous: 0 },
      churnRate: { current: 1 / 3, previous: 0 },
      checkoutsStarted: { current: 4, previous: 1 },
      checkoutsPaid: { current: 1, previous: 1 },
      checkoutConversion: { current: 0.25, previous: 1 },
      notCollected: { current: [{ currency: 'EUR', amount: 9900 }], previous: [] },
    });
    // One point per UTC day of the period, MRR and active at each day's end.
    expect(analytics.series.map((point) => point.start)).toEqual(
      ['04', '05', '06', '07', '08', '09', '10'].map((date) => day(`2026-12-${date}`)),
    );
    expect(analytics.series[1]).toEqual({
      start: day('2026-12-05'),
      mrr: [
        { currency: 'EUR', amount: 8700 },
        { currency: 'USD', amount: 1000 },
      ],
      activeSubscriptions: 4,
      revenue: [{ currency: 'EUR', amount: 2900 }],
      newSubscriptions: 1,
      churnedSubscriptions: 0,
    });
    expect(analytics.series.at(-1)?.activeSubscriptions).toBe(3);
  });

  it('answers an instance that sold nothing with empty amounts and no rates', async () => {
    const analytics = await new GetAnalytics(new FakeReader(), noProducts, () => now).execute({
      period: 'today',
    });
    expect(analytics).toMatchObject({
      currencies: [],
      mrr: { current: [], previous: [] },
      churnRate: { current: null, previous: null },
      trialConversionRate: { current: null, previous: null },
      checkoutConversion: { current: null, previous: null },
    });
    expect(analytics.series).toHaveLength(1);
  });

  it('counts trials started and converted, without counting them as subscriptions (#240)', async () => {
    const reader = new FakeReader();
    reader.buckets = [
      // Previous period: one trial started and ended unpaid.
      row('2026-10-20', 'TRIAL_STARTED'),
      row('2026-11-03', 'TRIAL_ENDED'),
      // Current period: three trials started, two paid, one ended unpaid.
      row('2026-11-20', 'TRIAL_STARTED', { count: 3 }),
      row('2026-12-04', 'TRIAL_CONVERTED', { count: 2 }),
      row('2026-12-04', 'SUBSCRIPTION_STARTED', {
        count: 2,
        mrrChange: 5800,
        mrrUp: 5800,
      }),
      row('2026-12-05', 'TRIAL_ENDED'),
    ];
    const analytics = await new GetAnalytics(reader, noProducts, () => now).execute({
      period: '30d',
    });
    expect(analytics).toMatchObject({
      trialsStarted: { current: 3, previous: 1 },
      trialConversions: { current: 2, previous: 0 },
      trialConversionRate: { current: 2 / 3, previous: 0 },
      // Only the paid ones are subscriptions: no churn from an unpaid trial.
      newSubscriptions: { current: 2, previous: 0 },
      churnedSubscriptions: { current: 0, previous: 0 },
      activeSubscriptions: { current: 2, previous: 0 },
    });
    expect(analytics.mrrMovement.new).toEqual([{ currency: 'EUR', amount: 5800 }]);
  });
});

function refusal(run: () => unknown) {
  try {
    run();
  } catch (error) {
    return error instanceof AnalyticsRangeError ? error.reason : error;
  }
  return null;
}

describe('custom ranges (#543)', () => {
  it('reads UTC dates, both included, after a previous range of as many days', () => {
    expect(customRange('2026-11-01', '2026-11-30', undefined, now)).toEqual({
      from: day('2026-11-01'),
      to: day('2026-12-01'),
      previousFrom: day('2026-10-02'),
      bucket: 'day',
      end: day('2026-12-01'),
    });
    // Up to today: it ends now; past 92 days, by month.
    expect(customRange('2026-01-01', '2026-12-10', undefined, now)).toMatchObject({
      bucket: 'month',
      end: now,
    });
  });

  it('refuses ranges it cannot read', () => {
    expect(refusal(() => customRange('2026-11-01', undefined, undefined, now))).toBe(
      'RANGE_INVALID',
    );
    expect(refusal(() => customRange('2026-11-02', '2026-11-01', undefined, now))).toBe(
      'RANGE_INVALID',
    );
    expect(refusal(() => customRange('2026-12-01', '2026-12-11', undefined, now))).toBe(
      'RANGE_INVALID',
    );
    expect(refusal(() => customRange('2020-01-01', '2026-12-01', 'month', now))).toBe(
      'RANGE_TOO_LONG',
    );
    expect(refusal(() => customRange('2024-01-01', '2026-12-01', 'day', now))).toBe(
      'INTERVAL_TOO_FINE',
    );
    expect(refusal(() => customRange('2024-01-01', '2026-12-01', 'week', now))).toBeNull();
  });

  it('refuses a period with a range', async () => {
    await expect(
      new GetAnalytics(new FakeReader(), noProducts, () => now).execute({
        period: '7d',
        from: '2026-11-01',
        to: '2026-11-30',
      }),
    ).rejects.toMatchObject({ reason: 'PERIOD_CONFLICT' });
  });

  it('gathers days into ISO weeks, the first one partial', async () => {
    const reader = new FakeReader();
    reader.buckets = [
      // Wednesday 2026-11-04 opens the range; Monday 2026-11-09 starts the next week.
      row('2026-11-04', 'PURCHASE_PAID', { collected: 100 }),
      row('2026-11-08', 'PURCHASE_PAID', { collected: 200 }),
      row('2026-11-09', 'PURCHASE_PAID', { collected: 400 }),
      // In the previous range (from 2026-10-21), before the range's first day.
      row('2026-11-03', 'PURCHASE_PAID', { collected: 800 }),
    ];
    const analytics = await new GetAnalytics(reader, noProducts, () => now).execute({
      from: '2026-11-04',
      to: '2026-11-17',
      interval: 'week',
    });
    expect(analytics).toMatchObject({ period: null, bucket: 'week', to: day('2026-11-18') });
    expect(
      analytics.series.map((point) => [point.start.toISOString().slice(0, 10), point.revenue]),
    ).toEqual([
      ['2026-11-04', [{ currency: 'EUR', amount: 300 }]],
      ['2026-11-09', [{ currency: 'EUR', amount: 400 }]],
      ['2026-11-16', []],
    ]);
    expect(analytics.revenue).toEqual({
      current: [{ currency: 'EUR', amount: 700 }],
      previous: [{ currency: 'EUR', amount: 800 }],
    });
  });

  it('reads only the prices of the products asked for', async () => {
    const asked: unknown[] = [];
    const reader = new (class extends FakeReader {
      override async revenueBefore(_date?: Date, prices?: string[] | null) {
        asked.push(prices);
        return [];
      }
    })();
    const products = { priceIds: async (ids: string[]) => ids.map((id) => `price_of_${id}`) };
    const analytics = await new GetAnalytics(reader, products, () => now).execute({
      period: '7d',
      productIds: ['prod_a', 'prod_a'],
    });
    expect(analytics.productIds).toEqual(['prod_a']);
    expect(asked).toEqual([['price_of_prod_a']]);
    await new GetAnalytics(reader, products, () => now).execute({ period: '7d' });
    expect(asked.at(-1)).toBeNull();
  });
});
