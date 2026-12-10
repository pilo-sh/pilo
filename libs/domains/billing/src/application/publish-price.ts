import type { PriceMappingState, SaleTax } from '../domain/billing.types.js';
import {
  PriceNotPublishableError,
  ProductTaxCodeRequiredError,
  ProviderPriceNotFoundError,
} from '../domain/errors.js';
import { PriceMapping } from '../domain/price-mapping.js';
import type { ProviderConfiguration } from '../domain/provider-configuration.js';
import type {
  BillingProvider,
  ProductTaxCodeRepository,
  PublicationContext,
  PublicationStores,
  PublishablePrice,
  PublishableProduct,
} from './billing.types.js';

// The tax code a provider is given for a catalog product: its own, else the application's
// default for that provider, else none.
export async function productTaxCode(
  taxCodes: ProductTaxCodeRepository,
  configuration: ProviderConfiguration,
  catalogProductId: string,
): Promise<string | null> {
  const own = await taxCodes.find(configuration.provider, catalogProductId);
  return (own ?? (await taxCodes.find(configuration.provider, null)))?.taxCode ?? null;
}

// With the provider as merchant of record, a product is sold only with a tax code the provider
// accepts for it.
export function assertSellableTaxCode(
  provider: BillingProvider,
  tax: SaleTax,
  catalogProductId: string,
  taxCode: string | null,
): void {
  if (
    tax.taxHandling === 'merchant_of_record' &&
    (taxCode === null || !provider.taxCodeSupport(taxCode).merchantOfRecordEligible)
  ) {
    throw new ProductTaxCodeRequiredError(catalogProductId, taxCode);
  }
}

// Publishes one catalog price to the provider (#437): the provider's product and price are
// created once, or found again, then the mapping is recorded through the very comparison the
// manual link goes through (`retrievePrice`, then `PriceMapping.create`), so the two paths
// cannot diverge. Repeating it changes nothing; after an attempt that stopped halfway it
// completes what is missing.
export async function publishPrice(
  stores: PublicationStores,
  context: PublicationContext,
  product: PublishableProduct,
  price: PublishablePrice,
): Promise<{ outcome: 'PUBLISHED' | 'UNCHANGED'; mapping: PriceMapping }> {
  const { configuration, provider, tax, now } = context;
  if (!product.active || !price.active) {
    throw new PriceNotPublishableError('INACTIVE');
  }
  const required = tax.priceTaxBehavior;
  const existing = await stores.mappings.find(price.priceId, configuration.id);
  if (existing?.origin === 'MANUAL' && !context.replaceManual) {
    throw new PriceNotPublishableError('LINKED_MANUALLY');
  }
  if (
    existing?.origin === 'CREATED' &&
    existing.satisfies(required) &&
    (await stores.products.find(product.productId, configuration.id))
  ) {
    return { outcome: 'UNCHANGED', mapping: existing };
  }
  const taxCode = await productTaxCode(stores.taxCodes, configuration, product.productId);
  assertSellableTaxCode(provider, tax, product.productId, taxCode);
  const { priceId, ...catalogPrice } = price;
  const { externalProductId, externalPriceId } = await provider.ensureProductAndPrice({
    catalogProductId: product.productId,
    catalogPriceId: priceId,
    name: product.name,
    description: product.description,
    taxCode,
    price: catalogPrice,
    taxBehavior: required ?? 'unspecified',
  });
  const known = await stores.products.find(product.productId, configuration.id);
  await stores.products.put({
    catalogProductId: product.productId,
    providerConfigurationId: configuration.id,
    externalProductId,
    createdAt: known?.createdAt ?? now,
    updatedAt: now,
  });
  const providerPrice = await provider.retrievePrice(externalPriceId);
  if (!providerPrice) {
    throw new ProviderPriceNotFoundError();
  }
  const mapping = PriceMapping.create({
    catalogPriceId: priceId,
    providerConfigurationId: configuration.id,
    externalPriceId,
    origin: 'CREATED',
    catalogPrice,
    providerPrice,
    requiredTaxBehavior: required,
    now,
  });
  await stores.mappings.put(mapping);
  await withdrawReplaced(provider, existing?.toState() ?? null, mapping.toState());
  return { outcome: 'PUBLISHED', mapping };
}

// The price Pilo created before is no longer offered; subscriptions billed with it keep it. A
// price the admin linked is theirs: it is never changed.
async function withdrawReplaced(
  provider: BillingProvider,
  replaced: PriceMappingState | null,
  current: PriceMappingState,
): Promise<void> {
  if (replaced?.origin === 'CREATED' && replaced.externalPriceId !== current.externalPriceId) {
    await provider.setPriceActive({
      externalPriceId: replaced.externalPriceId,
      catalogPriceId: replaced.catalogPriceId,
      active: false,
    });
  }
}
