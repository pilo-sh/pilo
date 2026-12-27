import { describe, expect, it } from 'vitest';
import type { BillingSubscriptionState, SubscriptionDiscount } from './billing.types.js';
import { NO_SUBSCRIPTION_EFFECTS } from './billing.constants.js';
import { monthlyAmount, subscriptionMrr, subscriptionRevenue } from './revenue.js';

const price = (amount: number, interval: 'month' | 'year', intervalCount = 1) => ({
  type: 'recurring' as const,
  amount,
  currency: 'EUR',
  interval,
  intervalCount,
  active: true,
});

describe('monthlyAmount', () => {
  it('normalizes a plan to a month, for its whole quantity', () => {
    expect(monthlyAmount(price(2900, 'month'), 1)).toBe(2900);
    expect(monthlyAmount(price(2900, 'month'), 3)).toBe(8700);
    expect(monthlyAmount(price(29_900, 'year'), 1)).toBe(2492);
    expect(monthlyAmount(price(9000, 'month', 3), 1)).toBe(3000);
    expect(monthlyAmount(price(48_000, 'year', 2), 1)).toBe(2000);
  });
});

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

function subscribed(
  discount: SubscriptionDiscount | null,
  period = { start: day('2026-10-01'), end: day('2026-11-01') },
): BillingSubscriptionState {
  return {
    id: 'bsu_1',
    organizationId: 'org_1',
    checkoutId: 'chk_1',
    providerConfigurationId: 'bpc_1',
    externalSubscriptionId: 'sub_1',
    catalogSubscriptionId: 'sub_c1',
    catalogPriceId: 'prc_pro',
    quantity: 1,
    pendingChange: null,
    status: 'ACTIVE',
    currentPeriodStart: period.start,
    currentPeriodEnd: period.end,
    cancelAtPeriodEnd: false,
    cancellationReason: null,
    cancellationComment: null,
    endRequestedFor: null,
    endReason: null,
    endedAt: null,
    discount,
    trialEndsAt: null,
    createdAt: period.start,
    updatedAt: period.start,
  };
}

const half = (endsAt: Date | null): SubscriptionDiscount => ({
  discountId: 'dsc_1',
  percentOff: 50,
  amountOff: null,
  currency: null,
  endsAt,
});

describe('MRR after discount (ADR-017, #181)', () => {
  it('counts what is billed a month while the discount applies', () => {
    expect(subscriptionMrr(price(2900, 'month'), subscribed(half(null)))).toBe(1450);
    expect(
      subscriptionMrr(
        price(29_900, 'year'),
        subscribed({
          discountId: 'dsc_2',
          percentOff: null,
          amountOff: 6000,
          currency: 'EUR',
          endsAt: null,
        }),
      ),
    ).toBe(1992);
    // A period that starts at or after the end is billed in full.
    expect(subscriptionMrr(price(2900, 'month'), subscribed(half(day('2026-10-01'))))).toBe(2900);
    expect(subscriptionMrr(price(2900, 'month'), subscribed(null))).toBe(2900);
  });

  it('raises the MRR once, at the first renewal the discount no longer covers', () => {
    const before = subscribed(half(day('2026-11-01')));
    const after = subscribed(half(day('2026-11-01')), {
      start: day('2026-11-01'),
      end: day('2026-12-01'),
    });
    const entries = subscriptionRevenue({
      before,
      after,
      effects: {
        ...NO_SUBSCRIPTION_EFFECTS,
        advance: { start: after.currentPeriodStart, end: after.currentPeriodEnd, plan: null },
      },
      invoice: null,
      priceOf: () => price(2900, 'month'),
      now: day('2026-11-01'),
    });
    expect(entries).toEqual([
      expect.objectContaining({
        kind: 'SUBSCRIPTION_CHANGED',
        mrrChange: 1450,
        deduplicationKey: 'discount-ended:bsu_1',
      }),
    ]);
    // A renewal still covered changes nothing; an end removes the discounted MRR.
    const covered = subscribed(half(null), { start: day('2026-11-01'), end: day('2026-12-01') });
    expect(
      subscriptionRevenue({
        before: subscribed(half(null)),
        after: covered,
        effects: {
          ...NO_SUBSCRIPTION_EFFECTS,
          advance: { start: covered.currentPeriodStart, end: covered.currentPeriodEnd, plan: null },
        },
        invoice: null,
        priceOf: () => price(2900, 'month'),
        now: day('2026-11-01'),
      }),
    ).toEqual([]);
    expect(
      subscriptionRevenue({
        before: subscribed(half(null)),
        after: { ...subscribed(half(null)), status: 'ENDED' },
        effects: { ...NO_SUBSCRIPTION_EFFECTS, end: 'PROVIDER_CANCELLED' },
        invoice: null,
        priceOf: () => price(2900, 'month'),
        now: day('2026-10-15'),
      }),
    ).toEqual([expect.objectContaining({ kind: 'SUBSCRIPTION_ENDED', mrrChange: -1450 })]);
  });

  it('keeps the discount through a plan change', () => {
    const before = subscribed(half(null));
    const after = { ...before, catalogPriceId: 'prc_team' };
    const prices: Record<string, ReturnType<typeof price>> = {
      prc_pro: price(2900, 'month'),
      prc_team: price(9900, 'month'),
    };
    expect(
      subscriptionRevenue({
        before,
        after,
        effects: {
          ...NO_SUBSCRIPTION_EFFECTS,
          change: { priceId: 'prc_team', quantity: 1, revisionId: 'prv_team' },
        },
        invoice: null,
        priceOf: (id) => (id ? prices[id]! : null),
        now: day('2026-10-15'),
      }),
    ).toEqual([expect.objectContaining({ kind: 'SUBSCRIPTION_CHANGED', mrrChange: 3500 })]);
  });
});
