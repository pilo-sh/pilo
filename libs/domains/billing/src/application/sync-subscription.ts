import type { SecretCipher } from '@pilo/encryption';
import type { WebhookEvent } from '../domain/webhook-event.js';
import { subscriptionRevenue } from '../domain/revenue.js';
import { providerFor } from './provider-for.js';
import { providerPlan } from './provider-plan.js';
import { pricesOf, revenueEntries } from './revenue-journal.js';
import type { SubscriptionLifecycle } from './subscription-lifecycle.js';
import type {
  BillingProvidersRegistry,
  CatalogPrices,
  Clock,
  PriceMappingRepository,
  ProviderConfigurationRepository,
  SalesStore,
  SyncSubscriptionJob,
} from './billing.types.js';

// Handles SUBSCRIPTION_UPDATED events (renewals paid or failed, plan changes, cancellations,
// ends) and sync jobs in the worker: it re-reads the exact subscription at the provider of its
// configuration, converges the billing subscription, then applies the effects to the catalog
// and the scheduler. Only a period or a plan the provider confirms reaches the catalog.
export class SyncSubscription {
  constructor(
    private readonly deps: {
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      store: SalesStore;
      lifecycle: SubscriptionLifecycle;
      mappings: PriceMappingRepository;
      prices: CatalogPrices;
      clock?: Clock;
    },
  ) {}

  async fromEvent(event: WebhookEvent): Promise<void> {
    if (event.externalObjectId) {
      await this.execute({
        providerConfigurationId: event.providerConfigurationId,
        externalSubscriptionId: event.externalObjectId,
      });
    }
  }

  async execute(input: SyncSubscriptionJob): Promise<void> {
    const { configurations, registry, cipher, store, lifecycle } = this.deps;
    const organizationId = await store.organizationOfSubscription(
      input.providerConfigurationId,
      input.externalSubscriptionId,
    );
    // A subscription Platform did not create, or not recorded yet (its checkout completes it).
    const configuration = organizationId
      ? await configurations.findById(input.providerConfigurationId)
      : null;
    if (!organizationId || !configuration) {
      return;
    }
    const current = await providerFor(registry, cipher, configuration).retrieveSubscription(
      input.externalSubscriptionId,
    );
    const now = this.deps.clock?.() ?? new Date();
    const known = await store.forOrganization(organizationId, (sales) =>
      sales.findSubscriptionByExternal(configuration.id, input.externalSubscriptionId),
    );
    // What the provider bills now, as a catalog plan (an ended subscription bills nothing).
    const plan =
      known && current.status !== 'ended'
        ? await providerPlan(this.deps.mappings, configuration.id, current, known)
        : null;
    const priceOf = await pricesOf(this.deps.prices, [
      known?.toState().catalogPriceId,
      plan?.catalogPriceId,
    ]);
    const converged = await store.forOrganization(organizationId, async (sales) => {
      const subscription = await sales.findSubscriptionByExternal(
        configuration.id,
        input.externalSubscriptionId,
      );
      if (!subscription) {
        return null;
      }
      const before = subscription.toState();
      const effects = subscription.converge(current, now, plan);
      await sales.saveSubscription(subscription);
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
    if (!converged) {
      return;
    }
    await lifecycle.ensureCatalogStarted(organizationId, converged.subscription);
    await lifecycle.apply(organizationId, converged.subscription, converged.effects);
  }
}
