import type { SecretCipher } from '@pilo/encryption';
import { subscriptionRevenue } from '../domain/revenue.js';
import { providerFor } from './provider-for.js';
import { pricesOf, revenueEntries } from './revenue-journal.js';
import type { SubscriptionLifecycle } from './subscription-lifecycle.js';
import type {
  BillingProvidersRegistry,
  CatalogPrices,
  Clock,
  PaymentGraceJob,
  ProviderConfigurationRepository,
  SalesStore,
} from './billing.types.js';

// The grace after a failed renewal is over (docs/BILLING.md § 5.3). The provider is re-read
// first: a recovered payment makes the action a no-op. Still unpaid: billing asks the provider
// to end the subscription, and only its confirmed end ends the billing and catalog
// subscriptions; the catalog's group rules decide what follows. The financial side always
// changes before ownership.
export class ExpirePaymentGrace {
  constructor(
    private readonly deps: {
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      store: SalesStore;
      lifecycle: SubscriptionLifecycle;
      prices: CatalogPrices;
      clock?: Clock;
    },
  ) {}

  async execute(input: PaymentGraceJob): Promise<void> {
    const { configurations, registry, cipher, store, lifecycle } = this.deps;
    const due = await store.forOrganization(input.organizationId, async (sales) => {
      const action = await sales.findAction(input.actionId);
      if (!action?.isPending) {
        return null;
      }
      const subscription = await sales.findSubscription(action.billingSubscriptionId);
      return subscription ? { subscription } : null;
    });
    if (!due) {
      return;
    }
    const state = due.subscription.toState();
    const configuration = await configurations.findById(state.providerConfigurationId);
    if (!configuration) {
      return;
    }
    const provider = providerFor(registry, cipher, configuration);
    const now = this.deps.clock?.() ?? new Date();
    const priceOf = await pricesOf(this.deps.prices, [state.catalogPriceId]);

    // 1. What the provider says now: recovered or ended in the meantime?
    const current = await provider.retrieveSubscription(state.externalSubscriptionId);
    const first = await store.forOrganization(input.organizationId, async (sales) => {
      const subscription = (await sales.findSubscription(state.id))!;
      const before = subscription.toState();
      const effects = subscription.converge(current, now);
      const action = (await sales.findAction(input.actionId))!;
      if (subscription.status !== 'PAST_DUE') {
        action.cancelled(now);
      } else {
        subscription.endRequested('PAYMENT_FAILURE', now);
      }
      await sales.saveSubscription(subscription);
      await sales.saveAction(action);
      await sales.recordRevenue(
        revenueEntries(
          subscriptionRevenue({
            before,
            after: subscription.toState(),
            effects,
            invoice: current.latestInvoice,
            priceOf,
            now,
          }),
        ),
      );
      return { subscription, effects };
    });
    await lifecycle.apply(input.organizationId, first.subscription, first.effects);
    if (first.subscription.status !== 'PAST_DUE') {
      return;
    }

    // 2. Still unpaid: the provider ends it, then billing and the catalog follow its answer.
    const ended = await provider.cancelSubscription(state.externalSubscriptionId, {
      atPeriodEnd: false,
    });
    const second = await store.forOrganization(input.organizationId, async (sales) => {
      const subscription = (await sales.findSubscription(state.id))!;
      const before = subscription.toState();
      const effects = subscription.converge(ended, now);
      const action = (await sales.findAction(input.actionId))!;
      action.done(now);
      await sales.saveSubscription(subscription);
      await sales.saveAction(action);
      await sales.recordRevenue(
        revenueEntries(
          subscriptionRevenue({
            before,
            after: subscription.toState(),
            effects,
            invoice: ended.latestInvoice,
            priceOf,
            now,
          }),
        ),
      );
      return { subscription, effects };
    });
    await lifecycle.apply(input.organizationId, second.subscription, second.effects);
  }
}
