import {
  STUB_BILLING_CONFIGURATION,
  STUB_BILLING_NOW,
  STUB_PROVIDER_PAGE_SIZE,
} from './backends.constants';
import type {
  StubBilling,
  StubCatalogProduct,
  StubPriceMapping,
  StubProviderPrice,
  StubImportSelection,
  StubProviderProduct,
} from './backends.types';

// The stub's import from the provider's own catalog (docs/BILLING.md § 5.14): the list, a page
// at a time, and the import, price by price, with the outcomes and reasons the screen words.

// Where a provider's price stands, and why it cannot be imported.
function priceView(billing: StubBilling, product: StubProviderProduct, price: StubProviderPrice) {
  const linked = billing.mappings.filter((one) => one.externalPriceId === price.externalPriceId);
  const status = linked.some((one) => one.origin === 'CREATED')
    ? 'CREATED_BY_PILO'
    : linked.length
      ? 'LINKED'
      : 'NEW';
  let reason = price.reason;
  if (status === 'CREATED_BY_PILO') reason = 'CREATED_BY_PILO';
  else if (status === 'LINKED') reason = 'ALREADY_LINKED';
  else if (!product.active) reason = 'PRODUCT_INACTIVE';
  else if (!price.active) reason = 'PRICE_INACTIVE';
  return {
    externalPriceId: price.externalPriceId,
    type: price.type,
    amount: price.amount,
    currency: price.currency,
    interval: price.interval,
    intervalCount: price.intervalCount,
    active: price.active,
    taxBehavior: price.taxBehavior,
    status,
    linkedTo: linked.map((one) => ({
      catalogPriceId: one.catalogPriceId,
      productId: owner(billing, one.catalogPriceId)?.id ?? '',
    })),
    importable: reason === null,
    reason,
  };
}

function owner(billing: StubBilling, catalogPriceId: string): StubCatalogProduct | undefined {
  return billing.products.find((one) => one.prices.some((price) => price.id === catalogPriceId));
}

// The catalog product a provider's product went into: the one holding a price linked to it.
function importedInto(billing: StubBilling, product: StubProviderProduct) {
  const external = new Set(product.prices.map((one) => one.externalPriceId));
  const linked = billing.mappings.find((one) => external.has(one.externalPriceId));
  return linked ? owner(billing, linked.catalogPriceId) : undefined;
}

export function providerCatalog(billing: StubBilling, cursor: string | undefined) {
  const start = cursor ? Number(cursor) : 0;
  const next = start + STUB_PROVIDER_PAGE_SIZE;
  return {
    items: billing.providerProducts.slice(start, next).map((product) => ({
      externalProductId: product.externalProductId,
      name: product.name,
      description: null,
      active: product.active,
      taxCode: null,
      merchantOfRecordEligible: null,
      createdByPilo: false,
      productId: importedInto(billing, product)?.id ?? null,
      prices: product.prices.map((price) => priceView(billing, product, price)),
    })),
    pageInfo: { nextCursor: next < billing.providerProducts.length ? String(next) : null },
  };
}

function importPrice(
  billing: StubBilling,
  product: StubProviderProduct,
  price: StubProviderPrice,
  into: StubCatalogProduct,
): StubPriceMapping {
  const catalogPriceId = `prc_${price.externalPriceId}`;
  into.prices.push({
    id: catalogPriceId,
    market: null,
    type: price.type,
    amount: price.amount ?? 0,
    currency: price.currency,
    interval: price.interval === 'month' || price.interval === 'year' ? price.interval : null,
    intervalCount: price.intervalCount,
    active: true,
  });
  const mapping: StubPriceMapping = {
    catalogPriceId,
    providerConfigurationId: STUB_BILLING_CONFIGURATION,
    externalPriceId: price.externalPriceId,
    origin: 'MANUAL',
    taxBehavior: price.taxBehavior,
    createdAt: STUB_BILLING_NOW,
  };
  billing.mappings.push(mapping);
  return mapping;
}

// The import's answer, or undefined when the selection names what the list does not have.
export function importCatalog(billing: StubBilling, selection: StubImportSelection[]) {
  const counts = { imported: 0, unchanged: 0, skipped: 0, failed: 0 };
  const items: Record<string, unknown>[] = [];
  const products: Record<string, unknown>[] = [];
  for (const wanted of selection) {
    const product = billing.providerProducts.find(
      (one) => one.externalProductId === wanted.externalProductId,
    );
    if (!product) return undefined;
    let into = importedInto(billing, product);
    let created = false;
    for (const { externalPriceId } of wanted.prices ?? []) {
      const price = product.prices.find((one) => one.externalPriceId === externalPriceId);
      if (!price) return undefined;
      const view = priceView(billing, product, price);
      const failure = billing.importFailures[price.externalPriceId];
      const item = {
        externalProductId: product.externalProductId,
        externalPriceId,
        outcome: 'IMPORTED',
        reason: null as string | null,
        productId: null as string | null,
        catalogPriceId: null as string | null,
        mapping: null as StubPriceMapping | null,
        error: null as Record<string, unknown> | null,
      };
      if (view.reason === 'ALREADY_LINKED') {
        counts.unchanged += 1;
        item.outcome = 'UNCHANGED';
        item.catalogPriceId = view.linkedTo[0]?.catalogPriceId ?? null;
      } else if (view.reason) {
        counts.skipped += 1;
        item.outcome = 'SKIPPED';
        item.reason = view.reason;
      } else if (failure) {
        counts.failed += 1;
        item.outcome = 'FAILED';
        item.error = {
          code: failure.code,
          message: failure.code,
          ...(failure.reason ? { details: { reason: failure.reason } } : {}),
        };
      } else {
        if (!into) {
          into = {
            id: `prd_${product.externalProductId}`,
            key: product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            name: product.name,
            active: false,
            prices: [],
          };
          billing.products.push(into);
          created = true;
        }
        counts.imported += 1;
        item.mapping = importPrice(billing, product, price, into);
        item.productId = into.id;
        item.catalogPriceId = item.mapping.catalogPriceId;
      }
      items.push(item);
    }
    if (into) {
      products.push({
        externalProductId: product.externalProductId,
        productId: into.id,
        productKey: into.key,
        created,
        taxCode: null,
        taxCodeRecorded: false,
        merchantOfRecordEligible: null,
      });
    }
  }
  return { items, products, counts };
}
