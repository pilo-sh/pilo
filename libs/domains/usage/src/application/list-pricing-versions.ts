import type { PricingVersion } from '../domain/pricing-version.js';
import type { PricingVersionRepository } from './usage.types.js';

export class ListPricingVersions {
  constructor(private readonly versions: PricingVersionRepository) {}

  execute(): Promise<PricingVersion[]> {
    return this.versions.list();
  }
}
