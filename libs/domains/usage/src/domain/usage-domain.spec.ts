import { describe, expect, it } from 'vitest';
import { CreditAccount } from './credit-account.js';
import { CreditGrant } from './credit-grant.js';
import { CreditLimitExceededError, UnknownMeterError, UsageInvalidError } from './errors.js';
import { costMicro, toMicro } from './micro.js';
import { MAX_SAFE_UNITS, MICRO } from './usage.constants.js';
import { PricingVersion } from './pricing-version.js';
import { UsageEvent } from './usage-event.js';

type RuleInput = {
  meter: string;
  dimensions: Record<string, string>;
  rate: number;
  priority: number;
};

const now = new Date('2026-10-05T10:00:00Z');
const meters = new Set(['llm.output_tokens', 'sandbox.seconds']);
const grant = (id: string, credits: number, expiresAt: Date | null, grantedAt = now) =>
  CreditGrant.issue({
    id,
    organizationId: 'org_1',
    origin: 'catalog',
    allocationId: null,
    reason: null,
    amountMicro: credits * 1_000_000,
    grantedAt,
    expiresAt,
  });

describe('micro-credits', () => {
  it('computes exactly and rounds costs up', () => {
    expect(toMicro(42.5, 'quantity')).toBe(42_500_000);
    expect(() => toMicro(0.000_000_1, 'rate')).toThrow(UsageInvalidError);
    // 3 tokens at 0.000001 credit = 3 micro-credits; 1.5 seconds at 0.000001 = 1.5 → 2.
    expect(costMicro(3_000_000, 1)).toBe(3);
    expect(costMicro(1_500_000, 1)).toBe(2);
    // 1e9 tokens at 0.004 credit: the product exceeds 2^53, exact with BigInt.
    expect(costMicro(1_000_000_000 * 1_000_000, 4000)).toBe(4_000_000_000_000);
  });

  it('refuses results beyond the safe range, even from valid inputs', () => {
    // 9e9 units at 1 000 000 credits each: each input is valid, the cost is not.
    expect(() => costMicro(MAX_SAFE_UNITS * MICRO, 1_000_000 * MICRO)).toThrow(
      CreditLimitExceededError,
    );
    expect(() => grant('grt_huge', 1_000_000_000_000, null)).toThrow(CreditLimitExceededError);
    // Two grants valid on their own, whose balance is not.
    const half = Math.floor(MAX_SAFE_UNITS / 2) + 1;
    const account = new CreditAccount([grant('grt_a', half, null)], 0);
    expect(() => account.receive(grant('grt_b', half, null))).toThrow(CreditLimitExceededError);
    // Debt accumulates within the same range.
    const indebted = new CreditAccount([], Number.MAX_SAFE_INTEGER - 1);
    expect(() => indebted.consume(2, now)).toThrow(CreditLimitExceededError);
  });
});

describe('PricingVersion', () => {
  const rules: RuleInput[] = [
    { meter: 'llm.output_tokens', dimensions: {}, rate: 0.004, priority: 0 },
    { meter: 'llm.output_tokens', dimensions: { provider: 'p1' }, rate: 0.006, priority: 0 },
    {
      meter: 'llm.output_tokens',
      dimensions: { provider: 'p1', model: 'm1' },
      rate: 0.01,
      priority: 0,
    },
  ];

  it('resolves the most specific rule, then the priority', () => {
    const version = PricingVersion.publish({ number: 1, rules, knownMeters: meters, now });
    expect(version.rateFor('llm.output_tokens', { provider: 'p1', model: 'm1' })?.rateMicro).toBe(
      10_000,
    );
    expect(version.rateFor('llm.output_tokens', { provider: 'p1', model: 'm2' })?.rateMicro).toBe(
      6000,
    );
    expect(version.rateFor('llm.output_tokens', { provider: 'p2' })?.rateMicro).toBe(4000);
    expect(version.rateFor('sandbox.seconds', {})).toBeNull();
  });

  it('refuses ambiguous rules and unknown meters', () => {
    const ambiguous: RuleInput[] = [
      { meter: 'llm.output_tokens', dimensions: { provider: 'p1' }, rate: 0.006, priority: 0 },
      { meter: 'llm.output_tokens', dimensions: { model: 'm1' }, rate: 0.008, priority: 0 },
    ];
    expect(() =>
      PricingVersion.publish({ number: 1, rules: ambiguous, knownMeters: meters, now }),
    ).toThrow(UsageInvalidError);
    const prioritized = [ambiguous[0]!, { ...ambiguous[1]!, priority: 1 }];
    const version = PricingVersion.publish({
      number: 1,
      rules: prioritized,
      knownMeters: meters,
      now,
    });
    expect(version.rateFor('llm.output_tokens', { provider: 'p1', model: 'm1' })?.rateMicro).toBe(
      8000,
    );
    // Different values on the same key never match together: no conflict.
    const disjoint: RuleInput[] = [
      { meter: 'llm.output_tokens', dimensions: { provider: 'p1' }, rate: 0.006, priority: 0 },
      { meter: 'llm.output_tokens', dimensions: { provider: 'p2' }, rate: 0.008, priority: 0 },
    ];
    expect(() =>
      PricingVersion.publish({ number: 1, rules: disjoint, knownMeters: meters, now }),
    ).not.toThrow();
    expect(() =>
      PricingVersion.publish({
        number: 1,
        rules: [{ meter: 'nope', dimensions: {}, rate: 1, priority: 0 }],
        knownMeters: meters,
        now,
      }),
    ).toThrow(UsageInvalidError);
  });
});

describe('UsageEvent', () => {
  it('rates each item with the pricing version and refuses unknown meters', () => {
    const pricing = PricingVersion.publish({
      number: 3,
      rules: [{ meter: 'llm.output_tokens', dimensions: {}, rate: 0.004, priority: 0 }],
      knownMeters: meters,
      now,
    });
    const record = (meter: string) =>
      UsageEvent.record({
        id: 'uev_1',
        organizationId: 'org_1',
        source: 'core',
        externalId: 'task_1',
        projectId: null,
        occurredAt: now,
        items: [
          { meter, quantity: 1000, dimensions: { model: 'm1' } },
          { meter: 'sandbox.seconds', quantity: 42.5, dimensions: {} },
        ],
        metadata: {},
        payloadHash: 'h',
        reservationId: null,
        pricing,
        activeMeters: meters,
        now,
      });
    const event = record('llm.output_tokens');
    expect(event.toState()).toMatchObject({ pricingVersion: 3, costMicro: 4_000_000 });
    expect(event.toState().items.map((item) => item.costMicro)).toEqual([4_000_000, 0]);
    expect(() => record('llm.unknown')).toThrow(UnknownMeterError);
  });
});

describe('CreditAccount', () => {
  it('spends the grants expiring first, then records debt repaid by the next grant', () => {
    const monthly = grant('grt_monthly', 10, new Date('2026-11-05T10:00:00Z'));
    const gift = grant('grt_gift', 5, null);
    const soon = grant('grt_soon', 2, new Date('2026-10-20T10:00:00Z'));
    const account = new CreditAccount([monthly, gift, soon], 0);
    const spent = account.consume(3_000_000, now);
    expect(spent.taken.map((part) => [part.grant.id, part.amount])).toEqual([
      ['grt_soon', 2_000_000],
      ['grt_monthly', 1_000_000],
    ]);
    expect(account.consume(20_000_000, now).debtAdded).toBe(6_000_000);
    expect(account.available(now)).toBe(-6_000_000);
    const next = grant('grt_next', 10, null);
    expect(account.receive(next)).toBe(6_000_000);
    expect(account.available(now)).toBe(4_000_000);
  });

  it('expires remaining credits', () => {
    const old = grant(
      'grt_old',
      10,
      new Date('2026-10-01T00:00:00Z'),
      new Date('2026-09-01T00:00:00Z'),
    );
    const account = new CreditAccount([old], 0);
    expect(account.expire(now).map((part) => part.amount)).toEqual([10_000_000]);
    expect(account.available(now)).toBe(0);
  });

  it('gives the next expiry with the credits left in the grants expiring then', () => {
    const at = new Date('2026-10-20T10:00:00Z');
    const account = new CreditAccount(
      [
        grant('grt_gift', 5, null),
        grant('grt_later', 10, new Date('2026-11-05T10:00:00Z')),
        grant('grt_soon', 2, at),
        grant('grt_soon_too', 3, at),
        grant('grt_gone', 4, new Date('2026-10-01T00:00:00Z'), new Date('2026-09-01T00:00:00Z')),
      ],
      0,
    );
    expect(account.nextExpiry(now)).toEqual({ at, amountMicro: 5_000_000 });
    account.consume(5_000_000, now);
    expect(account.nextExpiry(now)).toEqual({
      at: new Date('2026-11-05T10:00:00Z'),
      amountMicro: 10_000_000,
    });
    expect(new CreditAccount([grant('grt_gift', 5, null)], 0).nextExpiry(now)).toBeNull();
  });
});
