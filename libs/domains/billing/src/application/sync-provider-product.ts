import type { SecretCipher } from '@pilo/encryption';
import type { JobQueue } from '@pilo/jobs';
import { SYNC_PROVIDER_PRODUCT_JOB } from './billing.constants.js';
import { providerFor } from './provider-for.js';
import { productTaxCode } from './publish-price.js';
import type {
  BillingProvidersRegistry,
  CatalogPublications,
  PriceMappingRepository,
  ProductTaxCodeRepository,
  ProviderConfigurationRepository,
  ProviderProductRepository,
  SyncProviderProductJob,
} from './billing.types.js';

// The catalog changed a product or one of its prices: when Pilo published it, the worker brings
// the provider's objects to what the catalog says now (#437). Nothing is asked of the provider
// for a product Pilo never published.
export class RequestProviderProductSync {
  constructor(
    private readonly products: ProviderProductRepository,
    private readonly queue: JobQueue,
  ) {}

  async execute(input: { catalogProductId: string }): Promise<void> {
    if ((await this.products.listForProduct(input.catalogProductId)).length > 0) {
      await this.queue.enqueue(SYNC_PROVIDER_PRODUCT_JOB, input);
    }
  }
}

// Brings what Pilo published for one catalog product to what the catalog says now, in every
// configuration that still has its secrets: the product's name, description, tax code and
// availability, and the availability of the prices Pilo created. It re-reads the catalog, so a
// late or repeated job converges to the same provider objects. A price the admin linked by
// hand is never changed, and existing subscriptions keep their price whatever its availability.
export class SyncProviderProduct {
  constructor(
    private readonly deps: {
      configurations: ProviderConfigurationRepository;
      registry: BillingProvidersRegistry;
      cipher: SecretCipher;
      products: ProviderProductRepository;
      mappings: PriceMappingRepository;
      taxCodes: ProductTaxCodeRepository;
      catalog: CatalogPublications;
    },
  ) {}

  async execute(job: SyncProviderProductJob): Promise<void> {
    const { configurations, registry, cipher, products, mappings, taxCodes, catalog } = this.deps;
    const published = await products.listForProduct(job.catalogProductId);
    if (published.length === 0) {
      return;
    }
    const product = await catalog.product(job.catalogProductId);
    for (const row of published) {
      // One configuration after the other: each has its own account and its own calls.
      // oxlint-disable-next-line no-await-in-loop
      const configuration = await configurations.findById(row.providerConfigurationId);
      if (!configuration || configuration.status === 'RETIRED') {
        continue;
      }
      const provider = providerFor(registry, cipher, configuration);
      // oxlint-disable-next-line no-await-in-loop
      await provider.updateProduct({
        externalProductId: row.externalProductId,
        catalogProductId: row.catalogProductId,
        active: product?.active ?? false,
        details: product
          ? {
              name: product.name,
              description: product.description,
              // oxlint-disable-next-line no-await-in-loop
              taxCode: await productTaxCode(taxCodes, configuration, row.catalogProductId),
            }
          : null,
      });
      for (const price of product?.prices ?? []) {
        // oxlint-disable-next-line no-await-in-loop
        const mapping = await mappings.find(price.priceId, configuration.id);
        if (mapping?.origin === 'CREATED') {
          // oxlint-disable-next-line no-await-in-loop
          await provider.setPriceActive({
            externalPriceId: mapping.toState().externalPriceId,
            catalogPriceId: price.priceId,
            active: price.active,
          });
        }
      }
    }
  }
}
