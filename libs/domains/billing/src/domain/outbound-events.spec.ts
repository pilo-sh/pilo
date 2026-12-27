import { describe, expect, it } from 'vitest';
import type { BillingSubscriptionState, CheckoutState } from './billing.types.js';
import { billingSubscriptionEvents, checkoutEvents } from './outbound-events.js';

const start = new Date('2026-10-05T10:00:00.000Z');
const end = new Date('2026-11-05T10:00:00.000Z');
const now = new Date('2026-10-20T08:00:00.000Z');

const subscription: BillingSubscriptionState = {
  id: 'bsu_1',
  organizationId: 'org_a',
  checkoutId: 'chk_1',
  providerConfigurationId: 'bpc_a',
  externalSubscriptionId: 'sub_ext_1',
  catalogSubscriptionId: 'sub_1',
  catalogPriceId: 'prc_monthly',
  quantity: 1,
  pendingChange: null,
  status: 'ACTIVE',
  currentPeriodStart: start,
  currentPeriodEnd: end,
  cancelAtPeriodEnd: false,
  cancellationReason: null,
  cancellationComment: null,
  endRequestedFor: null,
  endReason: null,
  endedAt: null,
  discount: null,
  trialEndsAt: null,
  createdAt: start,
  updatedAt: start,
};

const checkout: CheckoutState = {
  id: 'chk_1',
  mode: 'payment',
  organizationId: 'org_a',
  providerConfigurationId: 'bpc_a',
  accountId: 'usr_ada',
  status: 'PENDING',
  externalSessionId: 'cs_1',
  url: 'https://checkout.example.com/cs_1',
  externalPaymentId: null,
  catalogPriceId: 'prc_pack',
  productRevisionId: 'prv_pack_1',
  productName: 'Pack',
  discountId: null,
  promotionCodeId: null,
  promotionCode: null,
  discountAmount: 0,
  trialDays: null,
  taxHandling: 'none',
  priceTaxBehavior: null,
  taxAmount: 0,
  interval: null,
  intervalCount: null,
  externalPriceId: 'price_pack',
  amount: 2000,
  currency: 'EUR',
  quantity: 1,
  createdAt: start,
  updatedAt: start,
};

const types = (events: { type: string }[]) => events.map((event) => event.type);

describe('billing outbound events', () => {
  it('reports a failed renewal once, with the catalog ids and never the provider ones', () => {
    const pastDue = { ...subscription, status: 'PAST_DUE' as const };
    expect(billingSubscriptionEvents(subscription, pastDue, now)).toEqual([
      {
        type: 'subscription.past_due',
        occurredAt: now,
        data: {
          subscriptionId: 'sub_1',
          organizationId: 'org_a',
          priceId: 'prc_monthly',
          quantity: 1,
          management: 'BILLING',
          status: 'past_due',
          currentPeriodStart: start.toISOString(),
          currentPeriodEnd: end.toISOString(),
        },
      },
    ]);
    expect(billingSubscriptionEvents(pastDue, pastDue, now)).toEqual([]);
    // Recovered, then failing again: a new failure.
    expect(types(billingSubscriptionEvents(subscription, pastDue, now))).toEqual([
      'subscription.past_due',
    ]);
    expect(billingSubscriptionEvents(pastDue, { ...pastDue, status: 'ENDED' }, now)).toEqual([]);
  });

  it('reports a cancellation asked at the provider, until the period end', () => {
    const canceled = { ...subscription, cancelAtPeriodEnd: true };
    const [event] = billingSubscriptionEvents(subscription, canceled, now);
    expect(event).toMatchObject({
      type: 'subscription.canceled',
      data: {
        status: 'canceled',
        canceledAt: now.toISOString(),
        endsAt: end.toISOString(),
        cancellation: null,
      },
    });
    // Why, when said (#533).
    const explained = { ...canceled, cancellationReason: 'UNUSED' as const };
    expect(billingSubscriptionEvents(subscription, explained, now)[0]?.data).toMatchObject({
      cancellation: { reason: 'UNUSED', comment: null },
    });
    expect(billingSubscriptionEvents(canceled, canceled, now)).toEqual([]);
    // Resumed at the provider (#520), from Pilo or the customer portal.
    expect(billingSubscriptionEvents(canceled, subscription, now)).toMatchObject([
      { type: 'subscription.resumed', data: { status: 'active', subscriptionId: 'sub_1' } },
    ]);
    expect(
      billingSubscriptionEvents(
        { ...canceled, status: 'ENDED' },
        { ...subscription, status: 'ENDED' },
        now,
      ),
    ).toEqual([]);
    // Ended at once: the catalog reports the end, there is nothing left to run.
    expect(billingSubscriptionEvents(subscription, { ...canceled, status: 'ENDED' }, now)).toEqual(
      [],
    );
  });

  it('reports an expired checkout once, not a paid or abandoned one', () => {
    const expired = { ...checkout, status: 'EXPIRED' as const };
    expect(checkoutEvents(checkout, expired, now)).toEqual([
      {
        type: 'checkout.expired',
        occurredAt: now,
        data: {
          checkoutId: 'chk_1',
          organizationId: 'org_a',
          accountId: 'usr_ada',
          mode: 'payment',
          revisionId: 'prv_pack_1',
          priceId: 'prc_pack',
          quantity: 1,
          amount: 2000,
          currency: 'EUR',
          createdAt: start.toISOString(),
        },
      },
    ]);
    expect(checkoutEvents(expired, expired, now)).toEqual([]);
    expect(checkoutEvents(checkout, { ...checkout, status: 'PAID' }, now)).toEqual([]);
    expect(checkoutEvents(checkout, { ...checkout, status: 'FAILED' }, now)).toEqual([]);
  });
});
