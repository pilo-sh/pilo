import type { PriceMapping } from '../domain/price-mapping.js';
import { PROVIDER_CATALOG_LIST_LIMITS } from './billing.constants.js';
import type { ProviderAccess } from './provider-access.js';
import { importRefusal } from './provider-catalog.js';
import type {
  CatalogDrafts,
  CatalogPublications,
  ImportedProductRepository,
  PriceMappingRepository,
  ProviderCatalogPriceView,
  ProviderCatalogProductView,
  ProviderCatalogView,
  ProviderProductRepository,
} from './billing.types.js';

// What the active configuration's provider already sells (#437): its products with their
// prices, read only, for an admin who sold with the provider before Pilo to choose what to
// import. Each price says whether the catalog knows it (mapped, created by Pilo, or new) and
// whether it can be imported, with the reason when it cannot. Nothing is read of another
// application: the configuration, its mappings and its key are the application's own.
export class ListProviderCatalog {
  constructor(
    private readonly deps: {
      access: ProviderAccess;
      mappings: PriceMappingRepository;
      imported: ImportedProductRepository;
      products: ProviderProductRepository;
      catalog: CatalogDrafts;
      publications: CatalogPublications;
    },
  ) {}

  async execute(input: { limit?: number; after?: string | null }): Promise<ProviderCatalogView> {
    const { access, mappings, imported, products, catalog, publications } = this.deps;
    const { configuration, provider } = await access.active();
    const page = await provider.listCatalog({
      limit: Math.min(
        input.limit ?? PROVIDER_CATALOG_LIST_LIMITS.default,
        PROVIDER_CATALOG_LIST_LIMITS.max,
      ),
      after: input.after ?? null,
    });
    const linked = new Map<string, PriceMapping[]>();
    for (const mapping of await mappings.list(configuration.id)) {
      const { externalPriceId } = mapping.toState();
      linked.set(externalPriceId, [...(linked.get(externalPriceId) ?? []), mapping]);
    }
    const catalogProducts = new Map<string, string>();
    // What Pilo published first, what was imported over it: an import record wins.
    for (const row of await products.list(configuration.id)) {
      catalogProducts.set(row.externalProductId, row.catalogProductId);
    }
    for (const row of await imported.list(configuration.id)) {
      catalogProducts.set(row.externalProductId, row.catalogProductId);
    }
    const items: ProviderCatalogProductView[] = [];
    for (const { prices, ...product } of page.products) {
      const views: ProviderCatalogPriceView[] = [];
      for (const price of prices) {
        const ours = linked.get(price.externalPriceId) ?? [];
        const reason = importRefusal({
          product,
          price,
          linked: ours.length > 0,
          requiredTaxBehavior: configuration.requiredTaxBehavior,
          catalog,
        });
        views.push({
          ...price,
          status: ours.length > 0 ? 'LINKED' : price.createdByPilo ? 'CREATED_BY_PILO' : 'NEW',
          // oxlint-disable-next-line no-await-in-loop -- a few catalog reads, one linked price at a time
          linkedTo: await Promise.all(
            ours.map(async (mapping) => {
              const { catalogPriceId } = mapping.toState();
              return {
                catalogPriceId,
                catalogProductId:
                  (await publications.productOfPrice(catalogPriceId))?.productId ?? null,
              };
            }),
          ),
          importable: reason === null,
          reason,
        });
      }
      items.push({
        ...product,
        catalogProductId: catalogProducts.get(product.externalProductId) ?? null,
        merchantOfRecordEligible:
          product.taxCode !== null &&
          provider.taxCodeSupport(product.taxCode).merchantOfRecordEligible,
        prices: views,
      });
    }
    return { items, next: page.next };
  }
}
