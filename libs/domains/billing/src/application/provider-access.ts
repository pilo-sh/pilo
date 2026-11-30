import type { SecretCipher } from '@pilo-platform/encryption';
import { BillingNotConfiguredError } from '../domain/errors.js';
import type { ProviderConfiguration } from '../domain/provider-configuration.js';
import { providerFor } from './provider-for.js';
import type {
  BillingProvider,
  BillingProvidersRegistry,
  ProviderConfigurationRepository,
} from './billing.types.js';

// The instance's active provider configuration and its adapter, secrets decrypted only to build
// it.
export class ProviderAccess {
  constructor(
    private readonly configurations: ProviderConfigurationRepository,
    private readonly registry: BillingProvidersRegistry,
    private readonly cipher: SecretCipher,
  ) {}

  async active(): Promise<{ configuration: ProviderConfiguration; provider: BillingProvider }> {
    const configuration = await this.configurations.active();
    if (!configuration) {
      throw new BillingNotConfiguredError();
    }
    return {
      configuration,
      provider: providerFor(this.registry, this.cipher, configuration),
    };
  }
}
