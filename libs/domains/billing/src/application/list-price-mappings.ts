import type { PriceMapping } from '../domain/price-mapping.js';
import type { PriceMappingRepository, ProviderConfigurationRepository } from './billing.types.js';

// The mappings of the active configuration; none when billing is not configured.
export class ListPriceMappings {
  constructor(
    private readonly configurations: ProviderConfigurationRepository,
    private readonly mappings: PriceMappingRepository,
  ) {}

  async execute(): Promise<PriceMapping[]> {
    const configuration = await this.configurations.active();
    return configuration ? this.mappings.list(configuration.id) : [];
  }
}
