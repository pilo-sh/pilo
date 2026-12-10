import { generateId } from '@pilo/ids';
import {
  IMPORT_SELECTION_MAX,
  IMPORTED_PRODUCT_KIND,
  IMPORTED_PRODUCT_NAME_MAX_LENGTH,
  PRODUCT_TAX_CODE_ID_PREFIX,
} from '../domain/billing.constants.js';
import type { ProviderCatalogProductDetails } from '../domain/billing.types.js';
import {
  BillingInvalidError,
  CatalogEntryRefusedError,
  CatalogPriceNotFoundError,
  CatalogProductNotFoundError,
  PriceTaxBehaviorMismatchError,
  ProviderPriceNotFoundError,
} from '../domain/errors.js';
import { PriceMapping } from '../domain/price-mapping.js';
import { IMPORT_PRICE_ERRORS, IMPORTED_PRICE_REFUSALS } from './billing.constants.js';
import type { ProviderAccess } from './provider-access.js';
import { comparableOf, importedProductKeys, importRefusal } from './provider-catalog.js';
import type {
  CatalogDrafts,
  CatalogPrices,
  CatalogPublications,
  Clock,
  Imported,
  ImportContext,
  ImportedProductRepository,
  ImportInput,
  ImportReport,
  ImportSelection,
  PriceImport,
  PriceMappingRepository,
  ProductTaxCodeRepository,
  ProviderProductRepository,
} from './billing.types.js';

// Imports provider prices the admin selected into the catalog (#437): for each, the catalog
// product (one per provider product) and the catalog price that say what the provider says are
// created through the catalog's own use cases, then mapped through the comparison every mapping
// goes through. The admin copies no id.
//
// The provider's objects stay the admin's: the mapping is recorded as `MANUAL`, the product is
// never recorded among those Pilo created, and nothing is ever written at the provider.
// A product is created not offered and without entitlements: nothing becomes purchasable until
// the admin completes and activates it.
//
// The two domains share no transaction. The provider is read and compared before anything is
// written, so the catalog is only written for a price whose mapping will hold; if a step still
// fails after that, what this price created is taken back (a product created for it is
// deleted, a price added to an older product is withdrawn) and the price answers FAILED.
export class ImportProviderCatalog {
  constructor(
    private readonly deps: {
      access: ProviderAccess;
      mappings: PriceMappingRepository;
      imported: ImportedProductRepository;
      products: ProviderProductRepository;
      taxCodes: ProductTaxCodeRepository;
      catalog: CatalogDrafts;
      catalogPrices: CatalogPrices;
      publications: CatalogPublications;
      clock?: Clock;
    },
  ) {}

  async execute(input: ImportInput): Promise<ImportReport> {
    const selected = input.products.reduce((count, product) => count + product.prices.length, 0);
    if (selected === 0 || selected > IMPORT_SELECTION_MAX) {
      throw new BillingInvalidError(
        `Between 1 and ${IMPORT_SELECTION_MAX} prices are imported at once`,
      );
    }
    const { configuration, provider } = await this.deps.access.active();
    const context: ImportContext = {
      configuration,
      provider,
      now: this.deps.clock?.() ?? new Date(),
      linked: new Map(
        (await this.deps.mappings.list(configuration.id)).map((mapping) => [
          mapping.toState().externalPriceId,
          mapping,
        ]),
      ),
      products: new Map(),
    };
    const items: PriceImport[] = [];
    for (const selection of input.products) {
      for (const price of selection.prices) {
        const item = {
          externalProductId: selection.externalProductId,
          externalPriceId: price.externalPriceId,
        };
        try {
          // One provider call after the other: an import must not hit the provider's rate limit.
          // oxlint-disable-next-line no-await-in-loop
          items.push({ ...item, ...(await this.importPrice(context, selection, price)) });
        } catch (error) {
          if (!IMPORT_PRICE_ERRORS.some((type) => error instanceof type)) {
            throw error;
          }
          items.push({
            ...item,
            outcome: 'FAILED',
            reason: null,
            catalogProductId: null,
            catalogPriceId: null,
            mapping: null,
            error,
          });
        }
      }
    }
    return { items, products: [...context.products.values()] };
  }

  private async importPrice(
    context: ImportContext,
    selection: ImportSelection,
    selected: ImportSelection['prices'][number],
  ): Promise<Imported> {
    const { catalog, catalogPrices, mappings, publications } = this.deps;
    const { configuration, provider, now } = context;
    const existing = context.linked.get(selected.externalPriceId);
    if (existing) {
      // Imported or linked before: nothing is asked of the provider, nothing is created.
      const { catalogPriceId } = existing.toState();
      return {
        outcome: 'UNCHANGED',
        reason: null,
        catalogProductId: (await publications.productOfPrice(catalogPriceId))?.productId ?? null,
        catalogPriceId,
        mapping: existing,
        error: null,
      };
    }
    const entry = await provider.retrieveCatalogPrice(selected.externalPriceId);
    if (!entry || entry.product.externalProductId !== selection.externalProductId) {
      throw new ProviderPriceNotFoundError();
    }
    const required = configuration.requiredTaxBehavior;
    const reason = importRefusal({
      ...entry,
      linked: false,
      requiredTaxBehavior: required,
      catalog,
    });
    const price = comparableOf(entry.price);
    if (reason === 'TAX_BEHAVIOR_MISMATCH' && required !== null) {
      // The rule of every mapping under a tax handling, answered as the manual link answers it.
      throw new PriceTaxBehaviorMismatchError(required, entry.price.taxBehavior);
    }
    if (reason !== null || price === null) {
      return {
        outcome: 'SKIPPED',
        reason: reason ?? 'INTERVAL_UNSUPPORTED',
        catalogProductId: null,
        catalogPriceId: null,
        mapping: null,
        error: null,
      };
    }
    // The manual link's read and comparison, before the catalog is written: a price that
    // changed at the provider since it was described leaves nothing behind.
    const providerPrice = await provider.retrievePrice(selected.externalPriceId);
    if (!providerPrice) {
      throw new ProviderPriceNotFoundError();
    }
    PriceMapping.assertSame({ catalogPrice: price, providerPrice, requiredTaxBehavior: required });

    const target = await this.catalogProduct(context, selection, entry.product);
    let catalogPriceId: string | null = null;
    let mapping: PriceMapping;
    try {
      const added = await catalog.addPrice({
        productId: target.productId,
        marketKey: selected.marketKey ?? null,
        price,
      });
      if (!added.added) {
        throw new CatalogEntryRefusedError(IMPORTED_PRICE_REFUSALS[added.reason]);
      }
      catalogPriceId = added.priceId;
      // What the catalog holds now, not what it was asked to hold.
      const catalogPrice = await catalogPrices.find(catalogPriceId);
      if (!catalogPrice) {
        throw new CatalogPriceNotFoundError();
      }
      mapping = PriceMapping.create({
        catalogPriceId,
        providerConfigurationId: configuration.id,
        externalPriceId: selected.externalPriceId,
        // The provider's price is the admin's: Pilo never withdraws nor replaces it in place.
        origin: 'MANUAL',
        catalogPrice,
        providerPrice,
        requiredTaxBehavior: required,
        now,
      });
      await mappings.put(mapping);
    } catch (error) {
      // No shared transaction with the catalog: what this price created there is taken back.
      if (target.created) {
        await catalog.discardProduct(target.productId);
        await this.deps.imported.delete(configuration.id, selection.externalProductId);
        context.products.delete(selection.externalProductId);
      } else if (catalogPriceId !== null) {
        await catalog.withdrawPrice(catalogPriceId);
      }
      throw error;
    }
    context.linked.set(selected.externalPriceId, mapping);
    const taxCodeRecorded = await this.recordTaxCode(context, target.productId, entry.product);
    context.products.set(selection.externalProductId, {
      externalProductId: selection.externalProductId,
      catalogProductId: target.productId,
      productKey: target.key,
      created:
        target.created || context.products.get(selection.externalProductId)?.created === true,
      taxCode: entry.product.taxCode,
      taxCodeRecorded,
      merchantOfRecordEligible:
        entry.product.taxCode !== null &&
        provider.taxCodeSupport(entry.product.taxCode).merchantOfRecordEligible,
    });
    return {
      outcome: 'IMPORTED',
      reason: null,
      catalogProductId: target.productId,
      catalogPriceId,
      mapping,
      error: null,
    };
  }

  // The catalog product of a provider product: the one it was imported into before, the one
  // Pilo published it for, or a new one, created not offered.
  private async catalogProduct(
    context: ImportContext,
    selection: ImportSelection,
    product: ProviderCatalogProductDetails,
  ): Promise<{ productId: string; key: string; created: boolean }> {
    const { catalog, imported, products } = this.deps;
    const { configuration, now } = context;
    const record = await imported.find(configuration.id, product.externalProductId);
    const published = record
      ? undefined
      : (await products.list(configuration.id)).find(
          (row) => row.externalProductId === product.externalProductId,
        );
    const knownId = record?.catalogProductId ?? published?.catalogProductId;
    if (knownId !== undefined) {
      const known = await catalog.product(knownId);
      if (known) {
        return { ...known, created: false };
      }
      if (!record) {
        // Pilo published it for a product the catalog no longer has.
        throw new CatalogProductNotFoundError();
      }
      // The admin deleted the product it was imported into: imported again, into a new one.
      await imported.delete(configuration.id, product.externalProductId);
    }
    const name =
      product.name.trim().slice(0, IMPORTED_PRODUCT_NAME_MAX_LENGTH) || product.externalProductId;
    const keys =
      selection.productKey === undefined ? importedProductKeys(product) : [selection.productKey];
    for (const key of keys) {
      // oxlint-disable-next-line no-await-in-loop -- the next key is tried only when this one is taken
      const drafted = await catalog.createProduct({
        key,
        name,
        kind: selection.kind ?? IMPORTED_PRODUCT_KIND,
      });
      if (!drafted.created) {
        if (drafted.reason === 'INVALID') {
          throw new CatalogEntryRefusedError('PRODUCT_INVALID');
        }
        continue;
      }
      // oxlint-disable-next-line no-await-in-loop -- once: the loop ends here
      const stored = await imported.claim({
        providerConfigurationId: configuration.id,
        externalProductId: product.externalProductId,
        catalogProductId: drafted.productId,
        createdAt: now,
      });
      if (stored.catalogProductId === drafted.productId) {
        return { productId: drafted.productId, key: drafted.key, created: true };
      }
      // Another import of the same provider product came first: its catalog product is used.
      // oxlint-disable-next-line no-await-in-loop
      await catalog.discardProduct(drafted.productId);
      // oxlint-disable-next-line no-await-in-loop
      const winner = await catalog.product(stored.catalogProductId);
      if (!winner) {
        throw new CatalogProductNotFoundError();
      }
      return { ...winner, created: false };
    }
    throw new CatalogEntryRefusedError('PRODUCT_KEY_TAKEN');
  }

  // The provider product's tax code becomes the catalog product's own when the provider can
  // take it back as given, the product has none of its own yet, and Pilo published the product
  // nowhere (a published product follows its code: that is the tax codes' own route). Answers
  // whether the catalog product's own code is the provider's.
  private async recordTaxCode(
    context: ImportContext,
    catalogProductId: string,
    product: ProviderCatalogProductDetails,
  ): Promise<boolean> {
    const { taxCodes, products } = this.deps;
    const { configuration, provider, now } = context;
    if (product.taxCode === null) {
      return false;
    }
    const own = await taxCodes.find(configuration.provider, catalogProductId);
    if (own) {
      return own.taxCode === product.taxCode;
    }
    if (
      !provider.taxCodeSupport(product.taxCode).valid ||
      (await products.listForProduct(catalogProductId)).length > 0
    ) {
      return false;
    }
    await taxCodes.put({
      id: generateId(PRODUCT_TAX_CODE_ID_PREFIX),
      provider: configuration.provider,
      catalogProductId,
      taxCode: product.taxCode,
      updatedAt: now,
    });
    return true;
  }
}
