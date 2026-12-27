import { BillingInvalidError } from './errors.js';
import { NO_SUBSCRIPTION_EFFECTS } from './billing.constants.js';
import type {
  BillingPlan,
  BillingSubscriptionState,
  CatalogPlan,
  DiscountState,
  PendingPlanChange,
  Cancellation,
  ProviderSubscription,
  SubscriptionEffects,
  SubscriptionDiscount,
  SubscriptionEndReason,
} from './billing.types.js';

// When a discount stops applying, from the subscription's first period: ONCE covers the first
// invoice, REPEATING the invoices of its months, FOREVER every invoice.
function subscriptionDiscount(
  discount: DiscountState,
  first: Pick<ProviderSubscription, 'currentPeriodStart' | 'currentPeriodEnd'>,
): SubscriptionDiscount {
  const value =
    discount.percentOff === null
      ? { percentOff: null, amountOff: discount.amountOff, currency: discount.currency }
      : { percentOff: discount.percentOff, amountOff: null, currency: null };
  let endsAt: Date | null = null;
  if (discount.duration === 'ONCE') {
    endsAt = first.currentPeriodEnd;
  } else if (discount.duration === 'REPEATING') {
    endsAt = new Date(first.currentPeriodStart);
    endsAt.setUTCMonth(endsAt.getUTCMonth() + discount.durationMonths!);
  }
  return { discountId: discount.id, ...value, endsAt };
}

// A paid subscription at the provider (docs/BILLING.md § 5.2-5.4), possibly starting with a free
// trial (TRIALING) that its first paid period ends, or whose failed first invoice makes it
// PAST_DUE like any renewal (#240). It converges to what the
// provider says when re-read; billing is the clock: only a period the provider confirms paid
// (status active) advances the catalog, a failed renewal only marks it PAST_DUE, and an end at
// the provider ends it. Ended subscriptions never move again.
export class BillingSubscription {
  private constructor(private state: BillingSubscriptionState) {}

  static started(input: {
    id: string;
    organizationId: string;
    checkoutId: string;
    providerConfigurationId: string;
    provider: ProviderSubscription;
    // What was sold (the checkout's snapshot).
    plan: BillingPlan;
    // The discount the checkout applied, if any.
    discount?: DiscountState | null;
    now: Date;
  }): BillingSubscription {
    return new BillingSubscription({
      id: input.id,
      organizationId: input.organizationId,
      checkoutId: input.checkoutId,
      providerConfigurationId: input.providerConfigurationId,
      externalSubscriptionId: input.provider.externalSubscriptionId,
      catalogSubscriptionId: null,
      catalogPriceId: input.plan.catalogPriceId,
      quantity: input.plan.quantity,
      pendingChange: null,
      // A free trial is its first period (#240).
      status: input.provider.trialEndsAt ? 'TRIALING' : 'ACTIVE',
      currentPeriodStart: input.provider.currentPeriodStart,
      currentPeriodEnd: input.provider.currentPeriodEnd,
      cancelAtPeriodEnd: input.provider.cancelAtPeriodEnd,
      cancellationReason: input.provider.cancellation?.reason ?? null,
      cancellationComment: input.provider.cancellation?.comment ?? null,
      endRequestedFor: null,
      endReason: null,
      endedAt: null,
      discount: input.discount ? subscriptionDiscount(input.discount, input.provider) : null,
      trialEndsAt: input.provider.trialEndsAt,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: BillingSubscriptionState): BillingSubscription {
    return new BillingSubscription({ ...state });
  }

  // `plan`: the provider's current price as a catalog price, when known.
  converge(
    provider: ProviderSubscription,
    now: Date,
    plan: BillingPlan | null = null,
  ): SubscriptionEffects {
    if (this.state.status === 'ENDED') {
      return NO_SUBSCRIPTION_EFFECTS;
    }
    const effects: SubscriptionEffects = { ...NO_SUBSCRIPTION_EFFECTS };
    if (provider.status === 'ended') {
      const reason = this.state.endRequestedFor ?? 'PROVIDER_CANCELLED';
      this.state = { ...this.state, status: 'ENDED', endReason: reason, endedAt: now };
      effects.end = reason;
    } else if (provider.status === 'active') {
      if (this.state.status === 'PAST_DUE') {
        this.state = { ...this.state, status: 'ACTIVE' };
        effects.recovered = true;
      }
      // A new period whose payment is not collected yet is not a renewal: nothing moves until
      // the provider says it is paid (or fails it: past_due).
      if (provider.currentPeriodEnd > this.state.currentPeriodEnd && !provider.currentPeriodPaid) {
        this.state = {
          ...this.state,
          cancelAtPeriodEnd: provider.cancelAtPeriodEnd,
          ...this.cancellationFrom(provider),
          updatedAt: now,
        };
        return effects;
      }
      const renewed = provider.currentPeriodEnd > this.state.currentPeriodEnd;
      // A new period starting where the paid one ended is a renewal; any other move of the
      // period comes with an immediate change (e.g. monthly to yearly).
      const atRenewal = renewed && provider.currentPeriodStart >= this.state.currentPeriodEnd;
      const changed = plan ? this.planChange(plan) : null;
      if (changed && !atRenewal) {
        effects.change = changed;
      }
      if (renewed) {
        // The first paid period ends a free trial.
        this.state = {
          ...this.state,
          status: this.state.status === 'TRIALING' ? 'ACTIVE' : this.state.status,
          currentPeriodStart: provider.currentPeriodStart,
          currentPeriodEnd: provider.currentPeriodEnd,
        };
        effects.advance = {
          start: provider.currentPeriodStart,
          end: provider.currentPeriodEnd,
          plan: changed && atRenewal ? changed : null,
        };
      }
      if (plan) {
        this.adopt(plan, renewed);
      }
    } else if (
      provider.status === 'past_due' &&
      (this.state.status === 'ACTIVE' || this.state.status === 'TRIALING')
    ) {
      this.state = { ...this.state, status: 'PAST_DUE' };
      effects.pastDue = true;
    }
    this.state = {
      ...this.state,
      cancelAtPeriodEnd: provider.cancelAtPeriodEnd,
      ...this.cancellationFrom(provider),
      updatedAt: now,
    };
    return effects;
  }

  // Why it is canceled (#533): what the provider says (its portal asks), else what was said in
  // Pilo; forgotten once it renews again.
  private cancellationFrom(provider: ProviderSubscription) {
    if (!provider.cancelAtPeriodEnd && provider.status !== 'ended') {
      return { cancellationReason: null, cancellationComment: null };
    }
    return provider.cancellation
      ? {
          cancellationReason: provider.cancellation.reason,
          cancellationComment: provider.cancellation.comment,
        }
      : {
          cancellationReason: this.state.cancellationReason,
          cancellationComment: this.state.cancellationComment,
        };
  }

  // Pilo asked the provider for this change: the convergence applies it with the revision
  // sold now.
  changeRequested(change: PendingPlanChange): void {
    this.state = { ...this.state, pendingChange: change, updatedAt: change.requestedAt };
  }

  // The catalog plan for the provider's plan, when it differs from the one applied.
  private planChange(plan: BillingPlan): CatalogPlan | null {
    const { catalogPriceId, quantity, pendingChange } = this.state;
    // A row written before D4: adopt the provider's plan as it is.
    if (catalogPriceId === null || quantity === null) {
      return null;
    }
    if (plan.catalogPriceId === catalogPriceId && plan.quantity === quantity) {
      return null;
    }
    const requested =
      pendingChange?.catalogPriceId === plan.catalogPriceId &&
      pendingChange.quantity === plan.quantity;
    return {
      priceId: plan.catalogPriceId,
      quantity: plan.quantity,
      ...(requested ? { revisionId: pendingChange.revisionId } : {}),
    };
  }

  // The provider's plan becomes the applied one; a requested change ends once applied, or at a
  // renewal that did not bring it.
  private adopt(plan: BillingPlan, renewed: boolean): void {
    const pending = this.state.pendingChange;
    const applied =
      pending?.catalogPriceId === plan.catalogPriceId && pending.quantity === plan.quantity;
    this.state = {
      ...this.state,
      catalogPriceId: plan.catalogPriceId,
      quantity: plan.quantity,
      pendingChange: applied || renewed ? null : pending,
    };
  }

  // Pilo asks the provider to end it: the end that follows is attributed to this reason.
  endRequested(
    reason: SubscriptionEndReason,
    now: Date,
    cancellation: Cancellation | null = null,
  ): void {
    this.state = {
      ...this.state,
      endRequestedFor: reason,
      ...(cancellation && {
        cancellationReason: cancellation.reason,
        cancellationComment: cancellation.comment?.trim() || null,
      }),
      updatedAt: now,
    };
  }

  // Pilo asks the provider to keep it after all (#520): an end Pilo asked for is forgotten, and
  // the provider's state follows through the convergence.
  resumeRequested(now: Date): void {
    if (this.state.status === 'ENDED') {
      throw new BillingInvalidError('This subscription has already ended');
    }
    if (!this.state.cancelAtPeriodEnd) {
      throw new BillingInvalidError('This subscription is not set to end');
    }
    this.state = { ...this.state, endRequestedFor: null, updatedAt: now };
  }

  linked(catalogSubscriptionId: string): void {
    this.state = { ...this.state, catalogSubscriptionId };
  }

  get id(): string {
    return this.state.id;
  }

  get status(): BillingSubscriptionState['status'] {
    return this.state.status;
  }

  get catalogSubscriptionId(): string | null {
    return this.state.catalogSubscriptionId;
  }

  get externalSubscriptionId(): string {
    return this.state.externalSubscriptionId;
  }

  get pendingChange(): PendingPlanChange | null {
    return this.state.pendingChange;
  }

  get currentPeriodEnd(): Date {
    return this.state.currentPeriodEnd;
  }

  toState(): BillingSubscriptionState {
    return { ...this.state };
  }
}
