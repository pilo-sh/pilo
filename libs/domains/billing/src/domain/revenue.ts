import { MONTHS_PER_YEAR } from './billing.constants.js';
import type {
  BillingSubscriptionState,
  ComparablePrice,
  ProviderInvoice,
  RevenueEntryDraft,
  SubscriptionEffects,
} from './billing.types.js';

// Monthly recurring revenue of a plan (docs/BILLING.md § Analytics): the amount billed for the
// whole quantity, divided by the months of the price's interval, in minor units per month.
export function monthlyAmount(price: ComparablePrice, quantity: number): number {
  const months =
    (price.interval === 'year' ? MONTHS_PER_YEAR : 1) * Math.max(price.intervalCount, 1);
  return Math.round((price.amount * quantity) / months);
}

// Whether a subscription's discount applies to its current period.
export function discountApplies(state: BillingSubscriptionState): boolean {
  const { discount } = state;
  return (
    discount !== null && (discount.endsAt === null || state.currentPeriodStart < discount.endsAt)
  );
}

// Whether its current period is still its free trial (#240): billing only moves the period on a
// paid one, so a trial whose first invoice failed (PAST_DUE) is still in it.
export function inTrial(state: BillingSubscriptionState): boolean {
  return state.trialEndsAt !== null && state.currentPeriodEnd <= state.trialEndsAt;
}

// A subscription's MRR: what its plan bills a month, after its discount while it applies
// (ADR-017, #181). A fixed amount is spread over the months of the price's interval. Nothing
// during a free trial (#240).
export function subscriptionMrr(price: ComparablePrice, state: BillingSubscriptionState): number {
  if (inTrial(state)) {
    return 0;
  }
  const base = monthlyAmount(price, state.quantity ?? 1);
  if (!discountApplies(state)) {
    return base;
  }
  const discount = state.discount!;
  if (discount.percentOff !== null) {
    return base - Math.round((base * discount.percentOff) / 100);
  }
  const months =
    (price.interval === 'year' ? MONTHS_PER_YEAR : 1) * Math.max(price.intervalCount, 1);
  return Math.max(0, base - Math.round(discount.amountOff / months));
}

// What a subscription's convergence adds to the revenue journal: its plan change, the invoice
// paid with a renewal or an immediate change, a cancellation asked at the provider, its end.
// `priceOf` gives the catalog price of a plan, null when unknown (no MRR is recorded then).
export function subscriptionRevenue(input: {
  before: BillingSubscriptionState;
  after: BillingSubscriptionState;
  effects: SubscriptionEffects;
  invoice: ProviderInvoice | null;
  priceOf: (priceId: string | null) => ComparablePrice | null;
  now: Date;
}): RevenueEntryDraft[] {
  const { before, after, effects, invoice, priceOf, now } = input;
  const entry = (
    fields: Pick<
      RevenueEntryDraft,
      'kind' | 'currency' | 'collected' | 'mrrChange' | 'deduplicationKey'
    > &
      Partial<Pick<RevenueEntryDraft, 'externalInvoiceId' | 'tax'>>,
  ): RevenueEntryDraft => ({
    organizationId: after.organizationId,
    providerConfigurationId: after.providerConfigurationId,
    billingSubscriptionId: after.id,
    billingPurchaseId: null,
    externalInvoiceId: null,
    tax: 0,
    occurredAt: now,
    ...fields,
  });
  const entries: RevenueEntryDraft[] = [];
  const previous = priceOf(before.catalogPriceId);
  const previousMrr = previous ? subscriptionMrr(previous, before) : 0;
  const trial = inTrial(before);

  // A trial's first paid period: the subscription starts, with its MRR on the plan it is paid
  // for (a change during the trial included).
  if (trial && !inTrial(after) && !effects.end) {
    const plan = priceOf(after.catalogPriceId);
    if (plan) {
      entries.push(
        entry({
          kind: 'TRIAL_CONVERTED',
          currency: plan.currency,
          collected: 0,
          mrrChange: 0,
          deduplicationKey: `trial-converted:${after.id}`,
        }),
        entry({
          kind: 'SUBSCRIPTION_STARTED',
          currency: plan.currency,
          collected: 0,
          mrrChange: subscriptionMrr(plan, after),
          deduplicationKey: `started:${after.id}`,
        }),
      );
    }
  }

  const planChanged =
    !trial &&
    (effects.change !== null || effects.advance?.plan) &&
    (before.catalogPriceId !== after.catalogPriceId || before.quantity !== after.quantity);
  // A renewal into a period the discount no longer covers: the MRR goes back up.
  const discountEnded =
    !trial && discountApplies(before) && !discountApplies(after) && !effects.end;
  if (planChanged || discountEnded) {
    const next = priceOf(after.catalogPriceId);
    const nextMrr = next ? subscriptionMrr(next, after) : 0;
    const key = planChanged
      ? `changed:${after.id}:${now.toISOString()}`
      : `discount-ended:${after.id}`;
    if (previous && next && previous.currency !== next.currency) {
      entries.push(
        entry({
          kind: 'SUBSCRIPTION_CHANGED',
          currency: previous.currency,
          collected: 0,
          mrrChange: -previousMrr,
          deduplicationKey: `${key}:from`,
        }),
        entry({
          kind: 'SUBSCRIPTION_CHANGED',
          currency: next.currency,
          collected: 0,
          mrrChange: nextMrr,
          deduplicationKey: `${key}:to`,
        }),
      );
    } else if (previous ?? next) {
      entries.push(
        entry({
          kind: 'SUBSCRIPTION_CHANGED',
          currency: (next ?? previous)!.currency,
          collected: 0,
          mrrChange: nextMrr - previousMrr,
          deduplicationKey: key,
        }),
      );
    }
  }

  if ((effects.advance || effects.change) && invoice?.paid && invoice.amountPaid > 0) {
    entries.push(
      entry({
        kind: 'SUBSCRIPTION_PAID',
        currency: invoice.currency,
        // Net of the tax the provider put on the invoice: tax is never revenue (#437).
        collected: Math.max(0, invoice.amountPaid - invoice.taxAmount),
        tax: Math.min(invoice.taxAmount, invoice.amountPaid),
        mrrChange: 0,
        externalInvoiceId: invoice.externalInvoiceId,
        deduplicationKey: `invoice:${invoice.externalInvoiceId}`,
      }),
    );
  }

  const current = priceOf(after.catalogPriceId) ?? previous;
  if (!trial && !before.cancelAtPeriodEnd && after.cancelAtPeriodEnd && !effects.end && current) {
    entries.push(
      entry({
        kind: 'SUBSCRIPTION_CANCELED',
        currency: current.currency,
        collected: 0,
        mrrChange: 0,
        deduplicationKey: `canceled:${after.id}:${after.currentPeriodEnd.toISOString()}`,
      }),
    );
  }

  // A trial that ends unpaid never started: no churn.
  if (effects.end && previous && trial) {
    entries.push(
      entry({
        kind: 'TRIAL_ENDED',
        currency: previous.currency,
        collected: 0,
        mrrChange: 0,
        deduplicationKey: `trial-ended:${after.id}`,
      }),
    );
  } else if (effects.end && previous) {
    entries.push(
      entry({
        kind: 'SUBSCRIPTION_ENDED',
        currency: previous.currency,
        collected: 0,
        mrrChange: -previousMrr,
        deduplicationKey: `ended:${after.id}`,
      }),
    );
  }
  return entries;
}
