import type { SecretCipher } from '@pilo-platform/encryption';
import type { WebhookEvent } from '../domain/webhook-event.js';
import { providerFor } from './provider-for.js';
import type { SubscriptionLifecycle } from './subscription-lifecycle.js';
import type {
  BillingProvidersRegistry,
  Clock,
  ProviderConfigurationRepository,
  SalesStore,
  SyncSubscriptionJob,
} from './billing.types.js';

// Handles SUBSCRIPTION_UPDATED events (renewals paid or failed, cancellations, ends) and sync
// jobs in the worker: it re-reads the exact subscription at the provider of its configuration,
// converges the billing subscription, then applies the effects to the catalog and the
// scheduler. Only a period the provider confirms paid advances the catalog.
export class SyncSubscription {
  constructor(
    private readonly deps: {
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      store: SalesStore;
      lifecycle: SubscriptionLifecycle;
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
    const converged = await store.forOrganization(organizationId, async (sales) => {
      const subscription = await sales.findSubscriptionByExternal(
        configuration.id,
        input.externalSubscriptionId,
      );
      if (!subscription) {
        return null;
      }
      const effects = subscription.converge(current, now);
      await sales.saveSubscription(subscription);
      return { subscription, effects };
    });
    if (!converged) {
      return;
    }
    await lifecycle.ensureCatalogStarted(organizationId, converged.subscription);
    await lifecycle.apply(organizationId, converged.subscription, converged.effects);
  }
}
