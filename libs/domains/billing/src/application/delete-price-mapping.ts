import { BillingNotConfiguredError, PriceMappingNotFoundError } from '../domain/errors.js';
import type { PriceMappingRepository, ProviderConfigurationRepository } from './billing.types.js';

// The catalog price can no longer be paid with the active configuration.
export class DeletePriceMapping {
  constructor(
    private readonly configurations: ProviderConfigurationRepository,
    private readonly mappings: PriceMappingRepository,
  ) {}

  async execute(input: { catalogPriceId: string }): Promise<void> {
    const configuration = await this.configurations.active();
    if (!configuration) {
      throw new BillingNotConfiguredError();
    }
    if (!(await this.mappings.delete(input.catalogPriceId, configuration.id))) {
      throw new PriceMappingNotFoundError();
    }
  }
}
