import { generateId } from '@pilo/ids';
import type { JobQueue } from '@pilo/jobs';
import type { BillingSubscription } from '../domain/billing-subscription.js';
import { DAY_IN_MS, SCHEDULED_ACTION_ID_PREFIX } from '../domain/billing.constants.js';
import type { SubscriptionEffects } from '../domain/billing.types.js';
import { ScheduledAction } from '../domain/scheduled-action.js';
import { PAYMENT_GRACE_JOB } from './billing.constants.js';
import type {
  BillingSettingsRepository,
  CatalogFulfilment,
  Clock,
  SalesStore,
} from './billing.types.js';

// What follows a subscription's convergence, once billing's transaction is committed (never a
// second connection under its lock). Each step is idempotent: a retry converges to the same
// catalog and the same scheduled actions.
export class SubscriptionLifecycle {
  constructor(
    private readonly deps: {
      store: SalesStore;
      catalog: CatalogFulfilment;
      queue: JobQueue;
      settings: BillingSettingsRepository;
      clock?: Clock;
    },
  ) {}

  // The catalog subscription of the sale's snapshot, started once per billing subscription.
  async ensureCatalogStarted(
    organizationId: string,
    subscription: BillingSubscription,
  ): Promise<void> {
    if (subscription.catalogSubscriptionId) {
      return;
    }
    const { store, catalog } = this.deps;
    const checkout = await store.forOrganization(organizationId, (sales) =>
      sales.findCheckout(subscription.toState().checkoutId),
    );
    if (!checkout) {
      return;
    }
    const sale = checkout.toState();
    const state = subscription.toState();
    const { subscriptionId } = await catalog.startSubscription({
      organizationId,
      revisionId: sale.productRevisionId,
      priceId: sale.catalogPriceId,
      quantity: sale.quantity,
      reference: subscription.id,
      periodStart: state.currentPeriodStart,
      periodEnd: state.currentPeriodEnd,
      trialEndsAt: state.trialEndsAt,
    });
    await store.forOrganization(organizationId, async (sales) => {
      const stored = await sales.findSubscription(subscription.id);
      if (stored && !stored.catalogSubscriptionId) {
        stored.linked(subscriptionId);
        await sales.saveSubscription(stored);
      }
    });
    subscription.linked(subscriptionId);
  }

  async apply(
    organizationId: string,
    subscription: BillingSubscription,
    effects: SubscriptionEffects,
  ): Promise<void> {
    const { store, catalog } = this.deps;
    const now = this.deps.clock?.() ?? new Date();
    // A change within the period first (its differential), then a new period (with the plan
    // it was renewed on).
    if (effects.change) {
      await catalog.changeSubscription({
        organizationId,
        reference: subscription.id,
        plan: effects.change,
      });
    }
    if (effects.advance) {
      await catalog.advanceSubscription({
        organizationId,
        reference: subscription.id,
        periodStart: effects.advance.start,
        periodEnd: effects.advance.end,
        ...(effects.advance.plan ? { plan: effects.advance.plan } : {}),
      });
    }
    if (effects.end) {
      await catalog.endSubscription({ organizationId, reference: subscription.id });
    }
    if (effects.recovered || effects.end) {
      // Nothing left to do for planned actions: a job firing later finds them cancelled.
      await store.forOrganization(organizationId, async (sales) => {
        const pending = await sales.pendingActions(subscription.id);
        // Sequential: one transaction connection.
        for (const action of pending) {
          action.cancelled(now);
          // oxlint-disable-next-line no-await-in-loop
          await sales.saveAction(action);
        }
      });
    }
    if (effects.pastDue) {
      await this.planGrace(organizationId, subscription, now);
    }
  }

  // Grace counts from the end of the paid period (docs/BILLING.md § 5.3).
  private async planGrace(
    organizationId: string,
    subscription: BillingSubscription,
    now: Date,
  ): Promise<void> {
    const { gracePeriodDays } = (await this.deps.settings.get()).toState();
    const periodEnd = subscription.currentPeriodEnd;
    const action = ScheduledAction.plan({
      id: generateId(SCHEDULED_ACTION_ID_PREFIX),
      organizationId,
      billingSubscriptionId: subscription.id,
      type: 'PAYMENT_GRACE_EXPIRED',
      executeAt: new Date(periodEnd.getTime() + gracePeriodDays * DAY_IN_MS),
      deduplicationKey: `grace:${subscription.id}:${periodEnd.toISOString()}`,
      now,
    });
    const planned = await this.deps.store.forOrganization(organizationId, (sales) =>
      sales.insertAction(action),
    );
    if (planned) {
      await this.deps.queue.enqueue(
        PAYMENT_GRACE_JOB,
        { organizationId, actionId: action.id },
        { startAfter: action.executeAt, singletonKey: action.id },
      );
    }
  }
}
