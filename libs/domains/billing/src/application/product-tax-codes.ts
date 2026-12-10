import { generateId } from '@pilo/ids';
import type { JobQueue } from '@pilo/jobs';
import {
  PRODUCT_TAX_CODE_ID_PREFIX,
  PRODUCT_TAX_CODE_MAX_LENGTH,
} from '../domain/billing.constants.js';
import {
  BillingInvalidError,
  CatalogProductNotFoundError,
  ProductTaxCodeInvalidError,
} from '../domain/errors.js';
import type { ProviderConfiguration } from '../domain/provider-configuration.js';
import { SYNC_PROVIDER_PRODUCT_JOB } from './billing.constants.js';
import type { ProviderAccess } from './provider-access.js';
import { assertSellableTaxCode } from './publish-price.js';
import type {
  BillingProvider,
  CatalogProducts,
  Clock,
  ProductTaxCodeRepository,
  ProductTaxCodesView,
  ProviderProductRepository,
} from './billing.types.js';

// How the active configuration's provider classifies what the application sells, for tax
// (#437): a default for the application, and a product's own when it differs. Billing data:
// the catalog knows no provider. A code is the provider's vocabulary, so it is kept per
// provider and outlives a change of account.
export class ProductTaxCodes {
  constructor(
    private readonly deps: {
      access: ProviderAccess;
      taxCodes: ProductTaxCodeRepository;
      products: ProviderProductRepository;
      catalog: CatalogProducts;
      queue: JobQueue;
      clock?: Clock;
    },
  ) {}

  async get(): Promise<ProductTaxCodesView> {
    const { configuration, provider } = await this.deps.access.active();
    return this.view(configuration, provider);
  }

  // null removes it.
  async setDefault(input: { taxCode: string | null }): Promise<ProductTaxCodesView> {
    return this.set(null, input.taxCode);
  }

  // null removes the product's own code: the default applies again.
  async setForProduct(input: {
    productId: string;
    taxCode: string | null;
  }): Promise<ProductTaxCodesView> {
    if ((await this.deps.catalog.existing([input.productId])).length === 0) {
      throw new CatalogProductNotFoundError();
    }
    return this.set(input.productId, input.taxCode);
  }

  private async set(
    catalogProductId: string | null,
    taxCode: string | null,
  ): Promise<ProductTaxCodesView> {
    const { access, taxCodes, products } = this.deps;
    const { configuration, provider } = await access.active();
    if (taxCode !== null) {
      if (taxCode.length === 0 || taxCode.length > PRODUCT_TAX_CODE_MAX_LENGTH) {
        throw new BillingInvalidError('taxCode is required');
      }
      if (!provider.taxCodeSupport(taxCode).valid) {
        throw new ProductTaxCodeInvalidError(taxCode);
      }
    }
    // What Pilo published follows: the product itself, or every product for the default.
    const published = await products.list();
    const affected = [
      ...new Set(
        published
          .map((product) => product.catalogProductId)
          .filter((id) => catalogProductId === null || id === catalogProductId),
      ),
    ];
    // With the provider as merchant of record, no product published in the active configuration
    // may be left without a code the provider accepts for it: checked before anything changes.
    const codes = await taxCodes.list(configuration.provider);
    const own = new Map(codes.map((code) => [code.catalogProductId, code.taxCode]));
    for (const product of published) {
      if (
        product.providerConfigurationId === configuration.id &&
        affected.includes(product.catalogProductId)
      ) {
        const next =
          catalogProductId === null
            ? (own.get(product.catalogProductId) ?? taxCode)
            : (taxCode ?? own.get(null) ?? null);
        assertSellableTaxCode(provider, configuration.tax, product.catalogProductId, next);
      }
    }
    if (taxCode === null) {
      await taxCodes.delete(configuration.provider, catalogProductId);
    } else {
      await taxCodes.put({
        id: generateId(PRODUCT_TAX_CODE_ID_PREFIX),
        provider: configuration.provider,
        catalogProductId,
        taxCode,
        updatedAt: this.deps.clock?.() ?? new Date(),
      });
    }
    await Promise.all(
      affected.map((id) =>
        this.deps.queue.enqueue(SYNC_PROVIDER_PRODUCT_JOB, { catalogProductId: id }),
      ),
    );
    return this.view(configuration, provider);
  }

  private async view(
    configuration: ProviderConfiguration,
    provider: BillingProvider,
  ): Promise<ProductTaxCodesView> {
    const codes = await this.deps.taxCodes.list(configuration.provider);
    return {
      provider: configuration.provider,
      defaultTaxCode: codes.find((code) => code.catalogProductId === null)?.taxCode ?? null,
      products: codes.flatMap((code) =>
        code.catalogProductId === null
          ? []
          : [{ productId: code.catalogProductId, taxCode: code.taxCode }],
      ),
      known: provider.taxCodes(),
    };
  }
}
