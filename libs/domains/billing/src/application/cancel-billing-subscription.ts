import type { SecretCipher } from '@pilo/encryption';
import type { JobQueue } from '@pilo/jobs';
import type { BillingSubscription } from '../domain/billing-subscription.js';
import type { Cancellation } from '../domain/billing.types.js';
import { BillingInvalidError, SubscriptionNotFoundError } from '../domain/errors.js';
import { SYNC_SUBSCRIPTION_JOB } from './billing.constants.js';
import type { BillingAccess } from './billing-access.js';
import { providerFor } from './provider-for.js';
import type {
  BillingProvidersRegistry,
  BillingSettingsRepository,
  Clock,
  ProviderConfigurationRepository,
  SalesStore,
  SubscriptionInput,
} from './billing.types.js';

// The organization cancels a paid subscription (docs/BILLING.md § 5.4). The provider is asked
// first; the catalog never changes here: the worker re-reads the provider (sync job, then its
// webhooks) and ends the catalog subscription only when the provider confirms the end, at the
// end of the paid period by default.
export class CancelBillingSubscription {
  constructor(
    private readonly deps: {
      access: BillingAccess;
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      settings: BillingSettingsRepository;
      store: SalesStore;
      queue: JobQueue;
      clock?: Clock;
    },
  ) {}

  async execute(
    input: SubscriptionInput & { atPeriodEnd?: boolean; cancellation?: Cancellation | null },
  ): Promise<BillingSubscription> {
    const { access, configurations, registry, cipher, settings, store, queue } = this.deps;
    await access.assertBillingManager(input.sessionToken, input.organizationId);
    const now = this.deps.clock?.() ?? new Date();
    const subscription = await store.forOrganization(input.organizationId, async (sales) => {
      const found = await sales.findSubscription(input.subscriptionId);
      if (!found) {
        throw new SubscriptionNotFoundError();
      }
      if (found.status === 'ENDED') {
        throw new BillingInvalidError('This subscription has already ended');
      }
      found.endRequested('USER_CANCELLED', now, input.cancellation ?? null);
      await sales.saveSubscription(found);
      return found;
    });
    const state = subscription.toState();
    const configuration = await configurations.findById(state.providerConfigurationId);
    if (!configuration) {
      throw new BillingInvalidError('The provider configuration of this subscription is gone');
    }
    const atPeriodEnd =
      input.atPeriodEnd ?? (await settings.get()).toState().cancellationTiming === 'END_OF_PERIOD';
    await providerFor(registry, cipher, configuration).cancelSubscription(
      state.externalSubscriptionId,
      { atPeriodEnd },
      input.cancellation ?? null,
    );
    await queue.enqueue(SYNC_SUBSCRIPTION_JOB, {
      providerConfigurationId: configuration.id,
      externalSubscriptionId: state.externalSubscriptionId,
    });
    return subscription;
  }
}
