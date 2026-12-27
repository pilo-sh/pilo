import type { CatalogEvent, PurchaseState, SubscriptionState } from './catalog.types.js';

// The events a saved subscription reports (ADR-018 § 2), from its state before and after the
// save: emitted on transitions only, so that saving the same state again emits nothing. Several
// periods that passed unnoticed are one renewal.
export function subscriptionEvents(
  before: SubscriptionState | null,
  after: SubscriptionState,
  now: Date,
): CatalogEvent[] {
  const data = subscriptionData(after);
  if (before === null) {
    return [{ type: 'subscription.started', data, occurredAt: now }];
  }
  const events: CatalogEvent[] = [];
  if (after.currentPeriodStart > before.currentPeriodStart && after.status !== 'ended') {
    events.push({ type: 'subscription.renewed', data, occurredAt: now });
  }
  if (!samePlan(before, after)) {
    events.push({
      type: 'subscription.changed',
      data: { ...data, previous: plan(before) },
      occurredAt: now,
    });
  }
  if (after.status === 'canceled' && before.status === 'active') {
    events.push({ type: 'subscription.canceled', data, occurredAt: now });
  }
  // A cancellation undone before the end (#520).
  if (after.status === 'active' && before.status === 'canceled') {
    events.push({ type: 'subscription.resumed', data, occurredAt: now });
  }
  if (after.status === 'ended' && before.status !== 'ended') {
    events.push({ type: 'subscription.ended', data, occurredAt: now });
  }
  return events;
}

export function purchaseEvents(
  before: PurchaseState | null,
  after: PurchaseState,
  now: Date,
): CatalogEvent[] {
  const data = purchaseData(after);
  if (before === null) {
    return [{ type: 'purchase.completed', data, occurredAt: now }];
  }
  return after.status === 'refunded' && before.status !== 'refunded'
    ? [{ type: 'purchase.refunded', data, occurredAt: now }]
    : [];
}

function plan(state: SubscriptionState) {
  return {
    productId: state.productId,
    revisionId: state.revisionId,
    priceId: state.priceId,
    quantity: state.quantity,
  };
}

function samePlan(before: SubscriptionState, after: SubscriptionState): boolean {
  return (
    before.productId === after.productId &&
    before.revisionId === after.revisionId &&
    before.priceId === after.priceId &&
    before.quantity === after.quantity
  );
}

function subscriptionData(state: SubscriptionState): Record<string, unknown> {
  return {
    subscriptionId: state.id,
    organizationId: state.organizationId,
    ...plan(state),
    status: state.status,
    management: state.management,
    currentPeriodStart: state.currentPeriodStart.toISOString(),
    currentPeriodEnd: state.currentPeriodEnd.toISOString(),
    canceledAt: state.canceledAt?.toISOString() ?? null,
    // Why (#533): null when nothing was said.
    cancellation:
      state.cancellationReason || state.cancellationComment
        ? { reason: state.cancellationReason, comment: state.cancellationComment }
        : null,
    endsAt: state.endsAt?.toISOString() ?? null,
  };
}

function purchaseData(state: PurchaseState): Record<string, unknown> {
  return {
    purchaseId: state.id,
    organizationId: state.organizationId,
    productId: state.productId,
    revisionId: state.revisionId,
    priceId: state.priceId,
    quantity: state.quantity,
    status: state.status,
    purchasedAt: state.purchasedAt.toISOString(),
    refundedAt: state.refundedAt?.toISOString() ?? null,
  };
}
