import type { Clock, ProviderConfigurationRepository } from './billing.types.js';

// Stops new payments (ADR-016): checkouts answer BILLING_NOT_CONFIGURED. The configuration stays
// operational for the relations it holds, with its key and its webhook endpoint.
export class DisconnectBillingProvider {
  constructor(
    private readonly configurations: ProviderConfigurationRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(): Promise<void> {
    const configuration = await this.configurations.active();
    if (!configuration) {
      return;
    }
    configuration.disconnect(this.clock());
    await this.configurations.save(configuration);
  }
}
