import type { SecretCipher } from '@pilo/encryption';
import type { JobQueue } from '@pilo/jobs';
import type { BillingSubscription } from '../domain/billing-subscription.js';
import type { PlanChangeTiming } from '../domain/billing.types.js';
import {
  BillingInvalidError,
  ChangeNotAllowedError,
  SubscriptionNotFoundError,
} from '../domain/errors.js';
import { SYNC_SUBSCRIPTION_JOB } from './billing.constants.js';
import type { BillingAccess } from './billing-access.js';
import { providerFor } from './provider-for.js';
import type {
  BillingProvidersRegistry,
  CatalogSales,
  Clock,
  PriceMappingRepository,
  ProviderConfigurationRepository,
  SalesStore,
  SubscriptionInput,
} from './billing.types.js';

// The organization changes the product, price or quantity of a paid subscription (docs/BILLING.md
// § 5.5). The catalog says whether and how; the provider is asked first, now (prorated,
// applied once that invoice is paid) or at the renewal. The catalog never changes here: the
// worker converges on what the provider then bills.
export class ChangeSubscriptionPlan {
  constructor(
    private readonly deps: {
      access: BillingAccess;
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      mappings: PriceMappingRepository;
      catalog: CatalogSales;
      store: SalesStore;
      queue: JobQueue;
      clock?: Clock;
    },
  ) {}

  async execute(
    input: SubscriptionInput & { priceId: string; quantity?: number; effective?: PlanChangeTiming },
  ): Promise<BillingSubscription> {
    const { access, configurations, registry, cipher, mappings, catalog, store, queue } = this.deps;
    await access.assertBillingManager(input.sessionToken, input.organizationId);
    const subscription = await store.forOrganization(input.organizationId, (sales) =>
      sales.findSubscription(input.subscriptionId),
    );
    if (!subscription) {
      throw new SubscriptionNotFoundError();
    }
    const state = subscription.toState();
    if (state.status === 'PAST_DUE') {
      throw new ChangeNotAllowedError('PAST_DUE');
    }
    if (state.status === 'ENDED' || state.cancelAtPeriodEnd || state.endRequestedFor) {
      throw new ChangeNotAllowedError('ENDING');
    }
    const change = await catalog.prepareChange({
      organizationId: input.organizationId,
      reference: subscription.id,
      priceId: input.priceId,
      ...(input.quantity === undefined ? {} : { quantity: input.quantity }),
    });
    if (!change.allowed) {
      throw new ChangeNotAllowedError(change.reason);
    }
    // Billed with the subscription's own configuration, active or not.
    const mapping = await mappings.find(change.priceId, state.providerConfigurationId);
    const configuration = await configurations.findById(state.providerConfigurationId);
    if (!mapping) {
      throw new ChangeNotAllowedError('PRICE_NOT_MAPPED');
    }
    if (!configuration) {
      throw new BillingInvalidError('The provider configuration of this subscription is gone');
    }
    // As at checkout: the new price carries the tax behaviour its configuration sells with.
    if (!mapping.satisfies(configuration.requiredTaxBehavior)) {
      throw new ChangeNotAllowedError('PRICE_TAX_BEHAVIOR_MISMATCH');
    }
    const timing = input.effective ?? change.timing;
    const externalPriceId = mapping.toState().externalPriceId;
    const now = this.deps.clock?.() ?? new Date();
    const requested = await store.forOrganization(input.organizationId, async (sales) => {
      const found = (await sales.findSubscription(subscription.id))!;
      found.changeRequested({
        catalogPriceId: change.priceId,
        revisionId: change.revisionId,
        quantity: change.quantity,
        externalPriceId,
        timing,
        requestedAt: now,
      });
      await sales.saveSubscription(found);
      return found;
    });
    await providerFor(registry, cipher, configuration).changeSubscription(
      state.externalSubscriptionId,
      { externalPriceId, quantity: change.quantity, timing },
    );
    await queue.enqueue(SYNC_SUBSCRIPTION_JOB, {
      providerConfigurationId: configuration.id,
      externalSubscriptionId: state.externalSubscriptionId,
    });
    return requested;
  }
}
