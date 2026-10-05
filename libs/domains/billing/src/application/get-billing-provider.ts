import { toProviderView } from './provider-view.js';
import type { ProviderConfigurationRepository, ProviderView } from './billing.types.js';

export class GetBillingProvider {
  constructor(private readonly configurations: ProviderConfigurationRepository) {}

  async execute(): Promise<ProviderView> {
    return toProviderView(await this.configurations.active());
  }
}
