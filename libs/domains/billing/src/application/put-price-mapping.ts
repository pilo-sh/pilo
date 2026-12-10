import { EXTERNAL_ID_MAX_LENGTH } from '../domain/billing.constants.js';
import {
  BillingInvalidError,
  CatalogPriceNotFoundError,
  ProviderPriceNotFoundError,
} from '../domain/errors.js';
import { PriceMapping } from '../domain/price-mapping.js';
import type { ProviderAccess } from './provider-access.js';
import type { CatalogPrices, Clock, PriceMappingRepository } from './billing.types.js';

// Maps a catalog price to a price already created at the provider, for the active
// configuration, once the provider confirms they say the same thing. With a tax handling, the
// provider's price must also carry the tax behaviour the configuration sells with.
export class PutPriceMapping {
  constructor(
    private readonly access: ProviderAccess,
    private readonly mappings: PriceMappingRepository,
    private readonly catalogPrices: CatalogPrices,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { catalogPriceId: string; externalPriceId: string }): Promise<PriceMapping> {
    if (
      input.externalPriceId.length === 0 ||
      input.externalPriceId.length > EXTERNAL_ID_MAX_LENGTH
    ) {
      throw new BillingInvalidError('externalPriceId is required');
    }
    const { configuration, provider } = await this.access.active();
    const catalogPrice = await this.catalogPrices.find(input.catalogPriceId);
    if (!catalogPrice) {
      throw new CatalogPriceNotFoundError();
    }
    const providerPrice = await provider.retrievePrice(input.externalPriceId);
    if (!providerPrice) {
      throw new ProviderPriceNotFoundError();
    }
    const mapping = PriceMapping.create({
      catalogPriceId: input.catalogPriceId,
      providerConfigurationId: configuration.id,
      externalPriceId: input.externalPriceId,
      origin: 'MANUAL',
      catalogPrice,
      providerPrice,
      requiredTaxBehavior: configuration.requiredTaxBehavior,
      now: this.clock(),
    });
    await this.mappings.put(mapping);
    return mapping;
  }
}
