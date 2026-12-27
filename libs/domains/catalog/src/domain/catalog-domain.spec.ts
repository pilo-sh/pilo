import { describe, expect, it } from 'vitest';
import {
  differentialAllocations,
  oneTimeAllocations,
  recurringAllocations,
} from './allocations.js';
import type { AllocationDefinition, AllocationState } from './catalog.types.js';
import { effectiveEntitlements } from './entitlements.js';
import { CatalogInvalidError } from './errors.js';
import { ProductRevision } from './product-revision.js';
import { boundary, periodAt } from './periods.js';
import { Market } from './market.js';
import { ProductTranslation, resolveTranslation } from './product-translation.js';
import { Price } from './price.js';
import { Product } from './product.js';
import { resolvePrices } from './pricing.js';
import { Subscription } from './subscription.js';

const at = (iso: string) => new Date(iso);
const monthlyCredits = (amount: number): AllocationDefinition => ({
  unit: 'credits',
  amount,
  cadence: 'month',
  expiration: 'end_of_period',
  expirationDays: null,
});

describe('periods', () => {
  it('clamps months without drifting', () => {
    const anchor = at('2026-01-31T10:00:00Z');
    expect(boundary(anchor, 'month', 1, 1).toISOString()).toBe('2026-02-28T10:00:00.000Z');
    expect(boundary(anchor, 'month', 1, 2).toISOString()).toBe('2026-03-31T10:00:00.000Z');
    expect(boundary(anchor, 'year', 1, 1).toISOString()).toBe('2027-01-31T10:00:00.000Z');
  });

  it('finds the period containing an instant', () => {
    const period = periodAt(at('2026-01-12T00:00:00Z'), 'month', 1, at('2026-05-20T00:00:00Z'));
    expect([period.start.toISOString(), period.end.toISOString()]).toEqual([
      '2026-05-12T00:00:00.000Z',
      '2026-06-12T00:00:00.000Z',
    ]);
    expect(periodAt(at('2026-01-12T00:00:00Z'), 'week', 1, at('2026-01-20T00:00:00Z')).index).toBe(
      1,
    );
  });
});

describe('effectiveEntitlements', () => {
  it('combines SET and INCREMENT deterministically', () => {
    const result = effectiveEntitlements([
      { grant: { key: 'members.max', type: 'limit', mode: 'SET', value: 5 }, quantity: 1 },
      { grant: { key: 'members.max', type: 'limit', mode: 'INCREMENT', value: 5 }, quantity: 2 },
      { grant: { key: 'projects.max', type: 'limit', mode: 'SET', value: 20 }, quantity: 1 },
      {
        grant: { key: 'projects.max', type: 'limit', mode: 'SET', value: 'unlimited' },
        quantity: 1,
      },
      { grant: { key: 'projects.max', type: 'limit', mode: 'INCREMENT', value: 3 }, quantity: 1 },
      { grant: { key: 'custom_domain', type: 'boolean', mode: 'SET', value: false }, quantity: 1 },
      { grant: { key: 'export', type: 'boolean', mode: 'SET', value: false }, quantity: 1 },
      { grant: { key: 'export', type: 'boolean', mode: 'SET', value: true }, quantity: 1 },
      { grant: { key: 'seats', type: 'limit', mode: 'INCREMENT', value: 2 }, quantity: 1 },
    ]);
    expect(result).toEqual({
      'members.max': 15,
      'projects.max': 'unlimited',
      custom_domain: false,
      export: true,
      seats: 2,
    });
  });
});

const createRevision = (overrides: Partial<Parameters<typeof ProductRevision.create>[0]>) =>
  ProductRevision.create({
    id: 'prv_1',
    productId: 'prd_1',
    number: 1,
    entitlements: [],
    allocations: [],
    knownTypes: new Map(),
    now: at('2026-10-05T10:00:00Z'),
    ...overrides,
  });

describe('ProductRevision', () => {
  it('validates entitlements and allocations', () => {
    expect(() =>
      createRevision({
        entitlements: [{ key: 'export', type: 'boolean', mode: 'INCREMENT', value: true }],
      }),
    ).toThrow(CatalogInvalidError);
    expect(() =>
      createRevision({
        entitlements: [{ key: 'seats', type: 'limit', mode: 'INCREMENT', value: 'unlimited' }],
      }),
    ).toThrow(CatalogInvalidError);
    expect(() =>
      createRevision({
        entitlements: [{ key: 'seats', type: 'limit', mode: 'SET', value: 3 }],
        knownTypes: new Map([['seats', 'boolean']]),
      }),
    ).toThrow(CatalogInvalidError);
    expect(() =>
      createRevision({
        allocations: [
          {
            unit: 'meter:api.requests',
            amount: 10,
            cadence: 'month',
            expiration: 'never',
            expirationDays: null,
          },
        ],
      }),
    ).toThrow(CatalogInvalidError);
    expect(() =>
      createRevision({ allocations: [{ ...monthlyCredits(10), cadence: 'once' }] }),
    ).toThrow(CatalogInvalidError);
    const revision = createRevision({
      allocations: [
        monthlyCredits(10_000),
        {
          unit: 'meter:api.requests',
          amount: 100_000,
          cadence: 'month',
          expiration: null,
          expirationDays: null,
        },
        { unit: 'credits', amount: 500, cadence: 'once', expiration: 'after', expirationDays: 30 },
      ],
    });
    expect(revision.allocations).toHaveLength(3);
  });
});

describe('Price', () => {
  it('requires an interval for recurring prices only', () => {
    expect(() =>
      Price.create({
        id: 'prc_1',
        productId: 'prd_1',
        marketId: null,
        type: 'one_time',
        amount: 19900,
        currency: 'EUR',
        interval: 'month',
        now: at('2026-10-05T10:00:00Z'),
      }),
    ).toThrow(CatalogInvalidError);
    expect(() =>
      Price.create({
        id: 'prc_1',
        productId: 'prd_1',
        marketId: null,
        type: 'recurring',
        amount: 2900,
        currency: 'eur',
        interval: 'month',
        now: at('2026-10-05T10:00:00Z'),
      }),
    ).toThrow(CatalogInvalidError);
  });

  it('gives a free trial to recurring prices only, of 1 to 365 days (#240)', () => {
    const price = (type: 'one_time' | 'recurring', trialDays: number | null) =>
      Price.create({
        id: 'prc_1',
        productId: 'prd_1',
        marketId: null,
        type,
        amount: 2900,
        currency: 'EUR',
        interval: type === 'recurring' ? 'month' : null,
        trialDays,
        now: at('2026-10-05T10:00:00Z'),
      });
    expect(price('recurring', null).trialDays).toBeNull();
    expect(() => price('one_time', 14)).toThrow(CatalogInvalidError);
    expect(() => price('recurring', 0)).toThrow(CatalogInvalidError);
    expect(() => price('recurring', 366)).toThrow(CatalogInvalidError);
    expect(() => price('recurring', 1.5)).toThrow(CatalogInvalidError);
    const trial = price('recurring', 14);
    expect(trial.trialDays).toBe(14);
    trial.setTrialDays(null, at('2026-10-06T10:00:00Z'));
    expect(trial.toState()).toMatchObject({
      trialDays: null,
      updatedAt: at('2026-10-06T10:00:00Z'),
    });
    expect(() => price('one_time', null).setTrialDays(7, at('2026-10-06T10:00:00Z'))).toThrow(
      CatalogInvalidError,
    );
  });
});

describe('metadata (#239)', () => {
  const now = at('2026-10-05T10:00:00Z');
  const product = (metadata: Record<string, string>) =>
    Product.create({
      id: 'prd_1',
      key: 'PRO',
      name: 'Pro',
      kind: 'plan',
      groupId: null,
      metadata,
      now,
    });

  it('keeps string pairs within the limits, and replaces the whole map', () => {
    expect(product({}).toState().metadata).toEqual({});
    const created = product({ icon: 'rocket', 'cms.id': '4821' });
    expect(created.toState().metadata).toEqual({ icon: 'rocket', 'cms.id': '4821' });
    created.change({ metadata: { icon: 'star' } }, now);
    expect(created.toState().metadata).toEqual({ icon: 'star' });
    created.change({ name: 'Pro+' }, now);
    expect(created.toState().metadata).toEqual({ icon: 'star' });

    const price = Price.create({
      id: 'prc_1',
      productId: 'prd_1',
      marketId: null,
      type: 'one_time',
      amount: 100,
      currency: 'EUR',
      metadata: { tier: 'a' },
      now,
    });
    price.setMetadata({}, now);
    expect(price.toState().metadata).toEqual({});
  });

  it('refuses too many keys, bad keys and long values', () => {
    const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`k${i}`, 'v']));
    expect(() => product(many)).toThrow(CatalogInvalidError);
    expect(() => product({ 'with space': 'v' })).toThrow(CatalogInvalidError);
    expect(() => product({ ['k'.repeat(41)]: 'v' })).toThrow(CatalogInvalidError);
    expect(() => product({ long: 'v'.repeat(501) })).toThrow(CatalogInvalidError);
    expect(() => product({ count: 3 as unknown as string })).toThrow(CatalogInvalidError);
  });
});

describe('Subscription', () => {
  const monthly = { interval: 'month' as const, intervalCount: 1 };
  const yearly = { interval: 'year' as const, intervalCount: 1 };
  const start = () =>
    Subscription.start({
      id: 'sub_1',
      organizationId: 'org_1',
      productId: 'prd_pro',
      revisionId: 'prv_1',
      priceId: 'prc_monthly',
      cadence: monthly,
      quantity: 1,
      now: at('2026-01-12T00:00:00Z'),
    });

  it('applies a scheduled change at the end of the period', () => {
    const subscription = start();
    subscription.scheduleChange(
      { productId: 'prd_free', revisionId: 'prv_9', priceId: 'prc_yearly', quantity: 1 },
      at('2026-01-20T00:00:00Z'),
    );
    subscription.advance((priceId) => (priceId === 'prc_yearly' ? yearly : monthly));
    expect(subscription.toState()).toMatchObject({
      productId: 'prd_free',
      revisionId: 'prv_9',
      currentPeriodStart: at('2026-02-12T00:00:00Z'),
      currentPeriodEnd: at('2027-02-12T00:00:00Z'),
      pendingChange: null,
    });
  });

  it('ends a canceled subscription at the end of the period', () => {
    const subscription = start();
    subscription.cancel('END_OF_PERIOD', at('2026-01-20T00:00:00Z'));
    expect(subscription.status).toBe('canceled');
    expect(subscription.advance(() => monthly)).toBe(false);
    expect(subscription.status).toBe('ended');
  });

  it('keeps why it was canceled, and forgets it on a resume (#533)', () => {
    const subscription = start();
    subscription.cancel('END_OF_PERIOD', at('2026-01-20T00:00:00Z'), {
      reason: 'MISSING_FEATURES',
      comment: '  no export  ',
    });
    expect(subscription.toState()).toMatchObject({
      cancellationReason: 'MISSING_FEATURES',
      cancellationComment: 'no export',
    });
    subscription.resume(at('2026-01-21T00:00:00Z'));
    expect(subscription.toState()).toMatchObject({
      cancellationReason: null,
      cancellationComment: null,
    });
  });
});

describe('allocations', () => {
  const anchor = at('2026-01-12T00:00:00Z');

  it('grants each recurring period once, with its expiry', () => {
    const grants = recurringAllocations({
      ownerId: 'sub_1',
      definitions: [monthlyCredits(10_000)],
      quantity: 1,
      anchor,
      from: anchor,
      to: at('2026-03-15T00:00:00Z'),
      reason: 'renewal',
    });
    expect(
      grants.map((grant) => [
        grant.reason,
        grant.periodStart.toISOString(),
        grant.expiresAt?.toISOString(),
      ]),
    ).toEqual([
      ['start', '2026-01-12T00:00:00.000Z', '2026-02-12T00:00:00.000Z'],
      ['renewal', '2026-02-12T00:00:00.000Z', '2026-03-12T00:00:00.000Z'],
      ['renewal', '2026-03-12T00:00:00.000Z', '2026-04-12T00:00:00.000Z'],
    ]);
    expect(
      oneTimeAllocations({
        ownerId: 'pur_1',
        definitions: [{ ...monthlyCredits(500), cadence: 'once', expiration: 'never' }],
        quantity: 2,
        at: anchor,
        reason: 'purchase',
      })[0]?.amount,
    ).toBe(1000);
  });

  it('grants only the differential on an immediate change, so plan changes create no credits', () => {
    const granted: AllocationState[] = [
      {
        id: 'alc_1',
        organizationId: 'org_1',
        subscriptionId: 'sub_1',
        purchaseId: null,
        unit: 'credits',
        amount: 10_000,
        reason: 'start',
        periodStart: anchor,
        periodEnd: at('2026-02-12T00:00:00Z'),
        expiresAt: at('2026-02-12T00:00:00Z'),
        idempotencyKey: 'k',
        createdAt: anchor,
      },
    ];
    const now = at('2026-01-20T00:00:00Z');
    const upgrade = differentialAllocations({
      definitions: [monthlyCredits(25_000)],
      quantity: 1,
      anchor,
      now,
      granted,
    });
    expect(upgrade.map((grant) => grant.amount)).toEqual([15_000]);
    const afterUpgrade = [
      ...granted,
      { ...granted[0]!, id: 'alc_2', amount: 15_000, reason: 'transition' as const },
    ];
    expect(
      differentialAllocations({
        definitions: [monthlyCredits(10_000)],
        quantity: 1,
        anchor,
        now,
        granted: afterUpgrade,
      }),
    ).toEqual([]);
    expect(
      differentialAllocations({
        definitions: [monthlyCredits(25_000)],
        quantity: 1,
        anchor,
        now,
        granted: afterUpgrade,
      }),
    ).toEqual([]);
  });
});

function translationIn(locale: string) {
  return ProductTranslation.write({
    revisionId: 'prv_1',
    locale,
    content: { name: locale, shortDescription: null, description: null, highlights: [] },
    now: at('2026-10-05T10:00:00Z'),
  });
}

describe('resolveTranslation', () => {
  const all = [translationIn('en-US'), translationIn('fr-FR'), translationIn('fr-BE')];

  it('falls back deterministically', () => {
    expect(resolveTranslation(all, 'fr-FR', 'en-US')?.locale).toBe('fr-FR');
    expect(resolveTranslation(all, 'fr-CA', 'en-US')?.locale).toBe('fr-BE');
    expect(resolveTranslation(all, 'de-DE', 'en-US')?.locale).toBe('en-US');
    expect(resolveTranslation(all, null, 'en')?.locale).toBe('en-US');
    expect(resolveTranslation([], 'fr', 'en')).toBeNull();
  });
});

describe('resolvePrices', () => {
  const now = at('2026-10-05T10:00:00Z');
  const fr = Market.create({
    id: 'mkt_fr',
    key: 'FR',
    name: 'France',
    countries: ['FR'],
    currency: 'EUR',
    now,
  });
  const us = Market.create({
    id: 'mkt_us',
    key: 'US',
    name: 'USA',
    countries: ['US'],
    currency: 'USD',
    now,
  });
  const price = (
    id: string,
    marketId: string | null,
    currency: string,
    interval: 'month' | 'year',
  ) =>
    Price.create({
      id,
      productId: 'prd_1',
      marketId,
      type: 'recurring',
      amount: 1000,
      currency,
      interval,
      now,
    });
  const prices = [
    price('prc_month', null, 'EUR', 'month'),
    price('prc_year', null, 'EUR', 'year'),
    price('prc_us_month', 'mkt_us', 'USD', 'month'),
  ];

  it('resolves per cadence, without mixing currencies', () => {
    expect(resolvePrices(prices, null).map((item) => item.id)).toEqual(['prc_month', 'prc_year']);
    expect(resolvePrices(prices, fr).map((item) => item.id)).toEqual(['prc_month', 'prc_year']);
    // The yearly default price is in EUR: not shown on the USD market.
    expect(resolvePrices(prices, us).map((item) => item.id)).toEqual(['prc_us_month']);
    expect(resolvePrices([price('prc_x', null, 'EUR', 'month')], us)).toEqual([]);
  });
});
