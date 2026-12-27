import type {
  BillingOutboundEvent,
  BillingSubscriptionState,
  CheckoutState,
} from './billing.types.js';

// The events a saved billing subscription reports, from its state before and after the save
// (ADR-018 § 2): on transitions only, so that converging again on the same provider state emits
// nothing. The ids are the catalog's, which the API answers with.
export function billingSubscriptionEvents(
  before: BillingSubscriptionState,
  after: BillingSubscriptionState,
  now: Date,
): BillingOutboundEvent[] {
  const events: BillingOutboundEvent[] = [];
  if (after.status === 'PAST_DUE' && (before.status === 'ACTIVE' || before.status === 'TRIALING')) {
    events.push({
      type: 'subscription.past_due',
      data: { ...subscriptionData(after), status: 'past_due' },
      occurredAt: now,
    });
  }
  if (after.cancelAtPeriodEnd && !before.cancelAtPeriodEnd && after.status !== 'ENDED') {
    events.push({
      type: 'subscription.canceled',
      data: {
        ...subscriptionData(after),
        status: 'canceled',
        canceledAt: now.toISOString(),
        // Why (#533): null when nothing was said.
        cancellation:
          after.cancellationReason || after.cancellationComment
            ? { reason: after.cancellationReason, comment: after.cancellationComment }
            : null,
        endsAt: after.currentPeriodEnd.toISOString(),
      },
      occurredAt: now,
    });
  }
  // The cancellation asked at the provider is undone (#520): the subscription renews again.
  if (!after.cancelAtPeriodEnd && before.cancelAtPeriodEnd && after.status !== 'ENDED') {
    events.push({
      type: 'subscription.resumed',
      data: {
        ...subscriptionData(after),
        status: after.status === 'PAST_DUE' ? 'past_due' : 'active',
      },
      occurredAt: now,
    });
  }
  return events;
}

export function checkoutEvents(
  before: CheckoutState,
  after: CheckoutState,
  now: Date,
): BillingOutboundEvent[] {
  if (after.status !== 'EXPIRED' || before.status === 'EXPIRED') {
    return [];
  }
  return [
    {
      type: 'checkout.expired',
      data: {
        checkoutId: after.id,
        organizationId: after.organizationId,
        accountId: after.accountId,
        mode: after.mode,
        revisionId: after.productRevisionId,
        priceId: after.catalogPriceId,
        quantity: after.quantity,
        amount: after.amount,
        currency: after.currency,
        createdAt: after.createdAt.toISOString(),
      },
      occurredAt: now,
    },
  ];
}

function subscriptionData(state: BillingSubscriptionState): Record<string, unknown> {
  return {
    subscriptionId: state.catalogSubscriptionId,
    organizationId: state.organizationId,
    priceId: state.catalogPriceId,
    quantity: state.quantity,
    management: 'BILLING',
    currentPeriodStart: state.currentPeriodStart.toISOString(),
    currentPeriodEnd: state.currentPeriodEnd.toISOString(),
  };
}
