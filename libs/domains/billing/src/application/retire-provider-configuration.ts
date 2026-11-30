import type { SecretCipher } from '@pilo-platform/encryption';
import {
  ConfigurationActiveError,
  ConfigurationInUseError,
  ConfigurationNotFoundError,
  ProviderCredentialsInsufficientError,
  ProviderCredentialsRejectedError,
} from '../domain/errors.js';
import { providerFor } from './provider-for.js';
import { toProviderConfigurationView } from './provider-view.js';
import type {
  BillingProvidersRegistry,
  Clock,
  ProviderConfigurationRepository,
  RetiredProviderConfiguration,
} from './billing.types.js';

// Retires a disconnected configuration once no financial relation uses it (ADR-009, ADR-016):
// the webhook endpoint Platform created is deleted at the provider, and only that one, then the
// secrets are erased. Its webhook address answers like an unknown one from then on.
export class RetireProviderConfiguration {
  constructor(
    private readonly configurations: ProviderConfigurationRepository,
    private readonly registry: BillingProvidersRegistry,
    private readonly cipher: SecretCipher,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(id: string): Promise<RetiredProviderConfiguration> {
    const configuration = await this.configurations.findById(id);
    if (!configuration) {
      throw new ConfigurationNotFoundError();
    }
    const usage = await this.configurations.usage(id);
    if (configuration.status === 'RETIRED') {
      return { ...toProviderConfigurationView(configuration, usage), webhookEndpointLeft: false };
    }
    // Checked before any call to the provider: the active one is disconnected first.
    if (configuration.status === 'ACTIVE') {
      throw new ConfigurationActiveError();
    }
    if (usage.subscriptions > 0 || usage.checkouts > 0) {
      throw new ConfigurationInUseError(usage.subscriptions, usage.checkouts);
    }
    const endpointId = configuration.toState().webhookEndpointId;
    let webhookEndpointLeft = false;
    if (endpointId !== null) {
      try {
        await providerFor(this.registry, this.cipher, configuration).deleteWebhookEndpoint(
          endpointId,
        );
      } catch (error) {
        // A key revoked at the provider, or no longer allowed to, cannot delete anything:
        // retiring must still be possible.
        if (
          !(error instanceof ProviderCredentialsRejectedError) &&
          !(error instanceof ProviderCredentialsInsufficientError)
        ) {
          throw error;
        }
        webhookEndpointLeft = true;
      }
    }
    configuration.retire(this.clock());
    await this.configurations.save(configuration);
    return { ...toProviderConfigurationView(configuration, usage), webhookEndpointLeft };
  }
}
