import type { SecretCipher } from '@pilo/encryption';
import { ORGANIZATION_ID_PLACEHOLDER } from '../domain/billing.constants.js';
import {
  BillingNotConfiguredError,
  BillingPortalNotConfiguredError,
  NoBillingCustomerError,
} from '../domain/errors.js';
import type { BillingAccess } from './billing-access.js';
import { providerFor } from './provider-for.js';
import type {
  BillingProvidersRegistry,
  BillingSettingsRepository,
  ProviderConfigurationRepository,
  SalesStore,
} from './billing.types.js';

// A billing manager opens the provider's customer portal (docs/BILLING.md § 5.7). Nothing is
// stored and nothing changes here: what the customer does in the portal reaches billing as
// provider events, like any other change, and coming back produces no state.
export class OpenBillingPortal {
  constructor(
    private readonly deps: {
      access: BillingAccess;
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      settings: BillingSettingsRepository;
      store: SalesStore;
    },
  ) {}

  async execute(input: { sessionToken: string; organizationId: string }): Promise<{ url: string }> {
    await this.deps.access.assertBillingManager(input.sessionToken, input.organizationId);
    return this.open(input);
  }

  // The admin opens it for an organization (#519), to hand the link to its billing manager. The
  // link acts as the customer until it expires: the admin route needs subscriptions management.
  async forAdmin(input: { organizationId: string }): Promise<{ url: string }> {
    return this.open(input);
  }

  private async open(input: { organizationId: string }): Promise<{ url: string }> {
    const { configurations, registry, cipher, settings, store } = this.deps;
    const { portalReturnUrlTemplate, cancellationTiming } = (await settings.get()).toState();
    if (!portalReturnUrlTemplate) {
      throw new BillingPortalNotConfiguredError();
    }
    // The configuration of the organization's paid subscription, otherwise the active one (one
    // provider per organization until routing by market, #58).
    const subscriptions = await store.forOrganization(input.organizationId, (sales) =>
      sales.listSubscriptions(),
    );
    const paid = subscriptions.find((subscription) => subscription.status !== 'ENDED');
    const configuration = paid
      ? await configurations.findById(paid.toState().providerConfigurationId)
      : await configurations.active();
    if (!configuration) {
      throw new BillingNotConfiguredError();
    }
    const customer = await store.forOrganization(input.organizationId, (sales) =>
      sales.customer(configuration.id),
    );
    if (!customer) {
      throw new NoBillingCustomerError();
    }
    return providerFor(registry, cipher, configuration).createPortalSession({
      externalCustomerId: customer.externalCustomerId,
      returnUrl: portalReturnUrlTemplate.replaceAll(
        ORGANIZATION_ID_PLACEHOLDER,
        input.organizationId,
      ),
      cancellation: cancellationTiming,
    });
  }
}
