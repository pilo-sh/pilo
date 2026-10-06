import type { SecretCipher } from '@pilo-platform/encryption';
import { generateId } from '@pilo-platform/ids';
import {
  PROVIDER_CONFIGURATION_ID_PREFIX,
  SECRET_MAX_LENGTH,
} from '../domain/billing.constants.js';
import {
  BillingAdapterUnavailableError,
  BillingInvalidError,
  ConfigurationKeyTakenError,
  UnknownProviderError,
} from '../domain/errors.js';
import { ProviderConfiguration } from '../domain/provider-configuration.js';
import { toProviderView } from './provider-view.js';
import type {
  BillingProvidersRegistry,
  Clock,
  ConfigureProviderInput,
  ProviderConfigurationRepository,
  ProviderView,
} from './billing.types.js';

// Plugs the SaaS's own provider account into its instance: the secrets are checked with the
// provider, encrypted, and the configuration becomes the active one for new payments. The
// previous one is kept and keeps receiving its customers' events at its own webhook path.
export class ConfigureBillingProvider {
  constructor(
    private readonly configurations: ProviderConfigurationRepository,
    private readonly registry: BillingProvidersRegistry,
    private readonly cipher: SecretCipher,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ConfigureProviderInput): Promise<ProviderView> {
    if (!this.registry.supports(input.provider)) {
      throw new UnknownProviderError(input.provider);
    }
    for (const [field, value] of [
      ['apiSecret', input.apiSecret],
      ['webhookSecret', input.webhookSecret],
    ] as const) {
      if (value.trim().length === 0 || value.length > SECRET_MAX_LENGTH) {
        throw new BillingInvalidError(`${field} is required`);
      }
    }
    // The provider's adapter must be deployed and speak Platform's protocol (ADR-010).
    if (!(await this.registry.describe(input.provider)).compatible) {
      throw new BillingAdapterUnavailableError(input.provider);
    }
    const provider = this.registry.create(input.provider, {
      apiSecret: input.apiSecret,
      webhookSecret: input.webhookSecret,
    });
    const { externalAccountId } = await provider.verifyCredentials();
    const now = this.clock();
    const configuration = ProviderConfiguration.create({
      id: generateId(PROVIDER_CONFIGURATION_ID_PREFIX),
      key: input.key,
      provider: input.provider,
      externalAccountId,
      apiSecret: this.cipher.encrypt(input.apiSecret),
      webhookSecret: this.cipher.encrypt(input.webhookSecret),
      now,
    });
    if ((await this.configurations.activate(configuration, now)) === 'key_taken') {
      throw new ConfigurationKeyTakenError();
    }
    return toProviderView(configuration);
  }
}
