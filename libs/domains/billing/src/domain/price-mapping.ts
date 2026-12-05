import { COMPARED_PRICE_FIELDS } from './billing.constants.js';
import type { ComparablePrice, PriceDifference, PriceMappingState } from './billing.types.js';
import { PriceMismatchError } from './errors.js';

// A catalog price and its counterpart at the provider, for one provider configuration. The
// catalog is the SaaS's commercial declaration: the provider's price must say the same thing.
export class PriceMapping {
  private constructor(private readonly state: PriceMappingState) {}

  static create(input: {
    catalogPriceId: string;
    providerConfigurationId: string;
    externalPriceId: string;
    catalogPrice: ComparablePrice;
    providerPrice: ComparablePrice;
    now: Date;
  }): PriceMapping {
    const differing: PriceDifference[] = COMPARED_PRICE_FIELDS.filter(
      (field) => input.catalogPrice[field] !== input.providerPrice[field],
    ).map((field) => ({
      field,
      catalog: input.catalogPrice[field],
      provider: input.providerPrice[field],
    }));
    if (differing.length > 0) {
      throw new PriceMismatchError(differing);
    }
    return new PriceMapping({
      catalogPriceId: input.catalogPriceId,
      providerConfigurationId: input.providerConfigurationId,
      externalPriceId: input.externalPriceId,
      createdAt: input.now,
    });
  }

  static restore(state: PriceMappingState): PriceMapping {
    return new PriceMapping({ ...state });
  }

  toState(): PriceMappingState {
    return { ...this.state };
  }
}
