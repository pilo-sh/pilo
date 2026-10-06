import { NO_SUBSCRIPTION_EFFECTS } from './billing.constants.js';
import type {
  BillingSubscriptionState,
  ProviderSubscription,
  SubscriptionEffects,
  SubscriptionEndReason,
} from './billing.types.js';

// A paid subscription at the provider (docs/BILLING.md § 5.2-5.4). It converges to what the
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
    now: Date;
  }): BillingSubscription {
    return new BillingSubscription({
      id: input.id,
      organizationId: input.organizationId,
      checkoutId: input.checkoutId,
      providerConfigurationId: input.providerConfigurationId,
      externalSubscriptionId: input.provider.externalSubscriptionId,
      catalogSubscriptionId: null,
      status: 'ACTIVE',
      currentPeriodStart: input.provider.currentPeriodStart,
      currentPeriodEnd: input.provider.currentPeriodEnd,
      cancelAtPeriodEnd: input.provider.cancelAtPeriodEnd,
      endRequestedFor: null,
      endReason: null,
      endedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  static restore(state: BillingSubscriptionState): BillingSubscription {
    return new BillingSubscription({ ...state });
  }

  converge(provider: ProviderSubscription, now: Date): SubscriptionEffects {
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
      if (provider.currentPeriodEnd > this.state.currentPeriodEnd) {
        this.state = {
          ...this.state,
          currentPeriodStart: provider.currentPeriodStart,
          currentPeriodEnd: provider.currentPeriodEnd,
        };
        effects.advance = { start: provider.currentPeriodStart, end: provider.currentPeriodEnd };
      }
    } else if (provider.status === 'past_due' && this.state.status === 'ACTIVE') {
      this.state = { ...this.state, status: 'PAST_DUE' };
      effects.pastDue = true;
    }
    this.state = { ...this.state, cancelAtPeriodEnd: provider.cancelAtPeriodEnd, updatedAt: now };
    return effects;
  }

  // Platform asks the provider to end it: the end that follows is attributed to this reason.
  endRequested(reason: SubscriptionEndReason, now: Date): void {
    this.state = { ...this.state, endRequestedFor: reason, updatedAt: now };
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

  get currentPeriodEnd(): Date {
    return this.state.currentPeriodEnd;
  }

  toState(): BillingSubscriptionState {
    return { ...this.state };
  }
}
