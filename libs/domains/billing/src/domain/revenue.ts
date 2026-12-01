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
      Partial<Pick<RevenueEntryDraft, 'externalInvoiceId'>>,
  ): RevenueEntryDraft => ({
    organizationId: after.organizationId,
    providerConfigurationId: after.providerConfigurationId,
    billingSubscriptionId: after.id,
    billingPurchaseId: null,
    externalInvoiceId: null,
    occurredAt: now,
    ...fields,
  });
  const entries: RevenueEntryDraft[] = [];
  const previous = priceOf(before.catalogPriceId);
  const previousMrr = previous ? monthlyAmount(previous, before.quantity ?? 1) : 0;

  const planChanged =
    before.catalogPriceId !== after.catalogPriceId || before.quantity !== after.quantity;
  if ((effects.change || effects.advance?.plan) && planChanged) {
    const next = priceOf(after.catalogPriceId);
    const nextMrr = next ? monthlyAmount(next, after.quantity ?? 1) : 0;
    const key = `changed:${after.id}:${now.toISOString()}`;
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
        collected: invoice.amountPaid,
        mrrChange: 0,
        externalInvoiceId: invoice.externalInvoiceId,
        deduplicationKey: `invoice:${invoice.externalInvoiceId}`,
      }),
    );
  }

  const current = priceOf(after.catalogPriceId) ?? previous;
  if (!before.cancelAtPeriodEnd && after.cancelAtPeriodEnd && !effects.end && current) {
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

  if (effects.end && previous) {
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
