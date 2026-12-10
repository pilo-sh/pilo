import { COMPARED_PRICE_FIELDS } from './billing.constants.js';
import type {
  ComparablePrice,
  PriceDifference,
  PriceMappingOrigin,
  PriceMappingState,
  ProviderPrice,
  ProviderPriceTaxBehavior,
} from './billing.types.js';
import { PriceMismatchError, PriceTaxBehaviorMismatchError } from './errors.js';

// A catalog price and its counterpart at the provider, for one provider configuration. The
// catalog is the SaaS's commercial declaration: the provider's price must say the same thing,
// whether the admin linked it by hand or Pilo created it (#437): both go through here.
export class PriceMapping {
  private constructor(private readonly state: PriceMappingState) {}

  static create(input: {
    catalogPriceId: string;
    providerConfigurationId: string;
    externalPriceId: string;
    origin: PriceMappingOrigin;
    catalogPrice: ComparablePrice;
    providerPrice: ProviderPrice;
    // What the configuration's tax handling requires of the provider's price; null: nothing.
    requiredTaxBehavior: ProviderPriceTaxBehavior | null;
    now: Date;
  }): PriceMapping {
    PriceMapping.assertSame(input);
    return new PriceMapping({
      catalogPriceId: input.catalogPriceId,
      providerConfigurationId: input.providerConfigurationId,
      externalPriceId: input.externalPriceId,
      origin: input.origin,
      taxBehavior: input.providerPrice.taxBehavior,
      createdAt: input.now,
    });
  }

  // The comparison every mapping goes through, whoever made the provider's price: the six
  // commercial fields say the same thing, and the provider's price carries the tax behaviour
  // the configuration requires. An import runs it before it writes anything in the catalog.
  static assertSame(input: {
    catalogPrice: ComparablePrice;
    providerPrice: ProviderPrice;
    requiredTaxBehavior: ProviderPriceTaxBehavior | null;
  }): void {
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
    if (
      input.requiredTaxBehavior !== null &&
      input.providerPrice.taxBehavior !== input.requiredTaxBehavior
    ) {
      throw new PriceTaxBehaviorMismatchError(
        input.requiredTaxBehavior,
        input.providerPrice.taxBehavior,
      );
    }
  }

  static restore(state: PriceMappingState): PriceMapping {
    return new PriceMapping({ ...state });
  }

  get origin(): PriceMappingOrigin {
    return this.state.origin;
  }

  // Whether the price may be sold under a tax handling that requires this behaviour of it.
  satisfies(requiredTaxBehavior: ProviderPriceTaxBehavior | null): boolean {
    return requiredTaxBehavior === null || this.state.taxBehavior === requiredTaxBehavior;
  }

  toState(): PriceMappingState {
    return { ...this.state };
  }
}
