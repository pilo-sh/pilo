import { describe, expect, it } from 'vitest';
import { purchaseEvents, subscriptionEvents } from './catalog-events.js';
import type { PurchaseState, SubscriptionState } from './catalog.types.js';

const start = new Date('2026-10-05T10:00:00.000Z');
const next = new Date('2026-11-05T10:00:00.000Z');
const now = new Date('2026-10-20T08:00:00.000Z');

const subscription: SubscriptionState = {
  id: 'sub_1',
  organizationId: 'org_a',
  productId: 'prd_pro',
  revisionId: 'rev_1',
  priceId: 'pri_monthly',
  quantity: 1,
  status: 'active',
  management: 'AUTONOMOUS',
  reference: null,
  startedAt: start,
  billingAnchor: start,
  currentPeriodStart: start,
  currentPeriodEnd: next,
  allocatedUntil: start,
  pendingChange: null,
  canceledAt: null,
  cancellationReason: null,
  cancellationComment: null,
  endsAt: null,
  trialEndsAt: null,
  createdAt: start,
  updatedAt: start,
};

const purchase: PurchaseState = {
  id: 'pur_1',
  organizationId: 'org_a',
  productId: 'prd_pack',
  revisionId: 'rev_2',
  priceId: 'pri_once',
  quantity: 2,
  status: 'completed',
  purchasedAt: start,
  refundedAt: null,
  reference: 'bpu_1',
  createdAt: start,
  updatedAt: start,
};

const types = (events: { type: string }[]) => events.map((event) => event.type);

describe('catalog events', () => {
  it('reports a new subscription with its ids and period, never its billing reference', () => {
    const [event] = subscriptionEvents(null, subscription, now);
    expect(event).toEqual({
      type: 'subscription.started',
      occurredAt: now,
      data: {
        subscriptionId: 'sub_1',
        organizationId: 'org_a',
        productId: 'prd_pro',
        revisionId: 'rev_1',
        priceId: 'pri_monthly',
        quantity: 1,
        status: 'active',
        management: 'AUTONOMOUS',
        currentPeriodStart: start.toISOString(),
        currentPeriodEnd: next.toISOString(),
        canceledAt: null,
        cancellation: null,
        endsAt: null,
      },
    });
  });

  it('reports transitions only: saving the same state again emits nothing', () => {
    expect(subscriptionEvents(subscription, { ...subscription, updatedAt: now }, now)).toEqual([]);
    const renewed = { ...subscription, currentPeriodStart: next, currentPeriodEnd: now };
    expect(types(subscriptionEvents(subscription, renewed, now))).toEqual(['subscription.renewed']);
    expect(types(subscriptionEvents(renewed, renewed, now))).toEqual([]);
  });

  it('reports a renewal that applies a scheduled change as both', () => {
    const after = {
      ...subscription,
      priceId: 'pri_yearly',
      currentPeriodStart: next,
      currentPeriodEnd: new Date('2027-11-05T10:00:00.000Z'),
    };
    const events = subscriptionEvents(subscription, after, now);
    expect(types(events)).toEqual(['subscription.renewed', 'subscription.changed']);
    expect(events[1]?.data).toMatchObject({
      priceId: 'pri_yearly',
      previous: {
        productId: 'prd_pro',
        revisionId: 'rev_1',
        priceId: 'pri_monthly',
        quantity: 1,
      },
    });
  });

  it('tells a cancellation at the period end from the end itself', () => {
    const canceled = {
      ...subscription,
      status: 'canceled' as const,
      canceledAt: now,
      endsAt: next,
    };
    expect(types(subscriptionEvents(subscription, canceled, now))).toEqual([
      'subscription.canceled',
    ]);
    // Why, when said (#533).
    const explained = { ...canceled, cancellationReason: 'TOO_EXPENSIVE' as const };
    expect(subscriptionEvents(subscription, explained, now)[0]?.data).toMatchObject({
      cancellation: { reason: 'TOO_EXPENSIVE', comment: null },
    });
    const ended = { ...canceled, status: 'ended' as const };
    expect(types(subscriptionEvents(canceled, ended, now))).toEqual(['subscription.ended']);
    // Resumed before the end (#520).
    expect(types(subscriptionEvents(canceled, subscription, now))).toEqual([
      'subscription.resumed',
    ]);
    // Ended at once: no cancellation pending, and no renewal for the period that ends it.
    const immediate = { ...subscription, status: 'ended' as const, canceledAt: now, endsAt: now };
    expect(types(subscriptionEvents(subscription, immediate, now))).toEqual(['subscription.ended']);
    const lazilyEnded = { ...canceled, status: 'ended' as const, currentPeriodStart: next };
    expect(types(subscriptionEvents(canceled, lazilyEnded, now))).toEqual(['subscription.ended']);
  });

  it('reports a purchase, then its refund once', () => {
    expect(purchaseEvents(null, purchase, now)).toEqual([
      {
        type: 'purchase.completed',
        occurredAt: now,
        data: {
          purchaseId: 'pur_1',
          organizationId: 'org_a',
          productId: 'prd_pack',
          revisionId: 'rev_2',
          priceId: 'pri_once',
          quantity: 2,
          status: 'completed',
          purchasedAt: start.toISOString(),
          refundedAt: null,
        },
      },
    ]);
    const refunded = { ...purchase, status: 'refunded' as const, refundedAt: now };
    expect(types(purchaseEvents(purchase, refunded, now))).toEqual(['purchase.refunded']);
    expect(purchaseEvents(refunded, refunded, now)).toEqual([]);
  });
});
