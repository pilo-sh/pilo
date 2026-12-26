import type { SecretCipher } from '@pilo/encryption';
import type { JobQueue } from '@pilo/jobs';
import type { BillingSubscription } from '../domain/billing-subscription.js';
import { BillingInvalidError, SubscriptionNotFoundError } from '../domain/errors.js';
import { SYNC_SUBSCRIPTION_JOB } from './billing.constants.js';
import type { BillingAccess } from './billing-access.js';
import { providerFor } from './provider-for.js';
import type {
  BillingProvidersRegistry,
  Clock,
  ProviderConfigurationRepository,
  SalesStore,
  SubscriptionInput,
} from './billing.types.js';

// The organization keeps a paid subscription set to end at the end of its period (#520). As for
// its cancellation, the provider is asked first and the worker re-reads it (sync job, then its
// webhooks): the catalog never ended it, so nothing changes there.
export class ResumeBillingSubscription {
  constructor(
    private readonly deps: {
      access: BillingAccess;
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      store: SalesStore;
      queue: JobQueue;
      clock?: Clock;
    },
  ) {}

  async execute(input: SubscriptionInput): Promise<BillingSubscription> {
    const { access, configurations, registry, cipher, store, queue } = this.deps;
    await access.assertBillingManager(input.sessionToken, input.organizationId);
    const now = this.deps.clock?.() ?? new Date();
    const subscription = await store.forOrganization(input.organizationId, async (sales) => {
      const found = await sales.findSubscription(input.subscriptionId);
      if (!found) {
        throw new SubscriptionNotFoundError();
      }
      found.resumeRequested(now);
      await sales.saveSubscription(found);
      return found;
    });
    const state = subscription.toState();
    const configuration = await configurations.findById(state.providerConfigurationId);
    if (!configuration) {
      throw new BillingInvalidError('The provider configuration of this subscription is gone');
    }
    await providerFor(registry, cipher, configuration).resumeSubscription(
      state.externalSubscriptionId,
    );
    await queue.enqueue(SYNC_SUBSCRIPTION_JOB, {
      providerConfigurationId: configuration.id,
      externalSubscriptionId: state.externalSubscriptionId,
    });
    return subscription;
  }
}
