import { toProviderConfigurationView } from './provider-view.js';
import type {
  ProviderConfigurationRepository,
  ProviderConfigurationView,
} from './billing.types.js';

// Every configuration with the relations still using it, so the admin sees which can be retired.
export class ListProviderConfigurations {
  constructor(private readonly configurations: ProviderConfigurationRepository) {}

  async execute(): Promise<ProviderConfigurationView[]> {
    const configurations = await this.configurations.list();
    return Promise.all(
      configurations.map(async (configuration) =>
        toProviderConfigurationView(
          configuration,
          await this.configurations.usage(configuration.id),
        ),
      ),
    );
  }
}
