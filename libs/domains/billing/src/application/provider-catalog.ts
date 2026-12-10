import {
  IMPORTED_PRODUCT_KEY_ATTEMPTS,
  IMPORTED_PRODUCT_KEY_MAX_LENGTH,
} from '../domain/billing.constants.js';
import type {
  ComparablePrice,
  PriceImportRefusal,
  ProviderCatalogPrice,
  ProviderCatalogProductDetails,
  ProviderPriceTaxBehavior,
} from '../domain/billing.types.js';
import { CATALOG_FIELD_REFUSALS } from './billing.constants.js';
import type { CatalogDrafts } from './billing.types.js';

// The catalog price that would say exactly what a provider's price says: its six compared
// fields, as `retrievePrice` reads them. null when no catalog price could (no whole amount per
// unit, or a period that is neither months nor years).
export function comparableOf(price: ProviderCatalogPrice): ComparablePrice | null {
  if (price.amount === null || price.shape !== null) {
    return null;
  }
  if (price.type === 'one_time') {
    return price.interval === null
      ? {
          type: 'one_time',
          amount: price.amount,
          currency: price.currency,
          interval: null,
          intervalCount: price.intervalCount,
          active: price.active,
        }
      : null;
  }
  if (price.interval !== 'month' && price.interval !== 'year') {
    return null;
  }
  return {
    type: 'recurring',
    amount: price.amount,
    currency: price.currency,
    interval: price.interval,
    intervalCount: price.intervalCount,
    active: price.active,
  };
}

// Why a provider's price cannot be imported, null when it can: the one rule the list and the
// import share (#437). A price is importable only when a catalog price can say exactly the same
// thing, so that the mapping's comparison always holds for it: the provider's price is what it
// is, and the catalog price is made from it.
export function importRefusal(input: {
  product: ProviderCatalogProductDetails;
  price: ProviderCatalogPrice;
  // A catalog price is mapped to it already.
  linked: boolean;
  // What the configuration's tax handling requires of its prices; null: nothing.
  requiredTaxBehavior: ProviderPriceTaxBehavior | null;
  catalog: Pick<CatalogDrafts, 'priceRefusal'>;
}): PriceImportRefusal | null {
  const { product, price } = input;
  if (input.linked) {
    return 'ALREADY_LINKED';
  }
  if (price.createdByPilo) {
    return 'CREATED_BY_PILO';
  }
  if (!product.active) {
    return 'PRODUCT_INACTIVE';
  }
  if (!price.active) {
    return 'PRICE_INACTIVE';
  }
  if (price.shape !== null) {
    return price.shape;
  }
  if (price.amount === null) {
    return 'FRACTIONAL_AMOUNT';
  }
  const comparable = comparableOf(price);
  if (comparable === null) {
    return 'INTERVAL_UNSUPPORTED';
  }
  const refused = input.catalog.priceRefusal(comparable);
  if (refused !== null) {
    return CATALOG_FIELD_REFUSALS[refused];
  }
  if (input.requiredTaxBehavior !== null && price.taxBehavior !== input.requiredTaxBehavior) {
    return 'TAX_BEHAVIOR_MISMATCH';
  }
  return null;
}

function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, IMPORTED_PRODUCT_KEY_MAX_LENGTH)
    .replace(/-+$/, '');
}

// The catalog keys tried for a product an import creates, in order: the provider's name as a
// key (`Pro plan` → `pro-plan`), numbered when taken (`pro-plan-2`…), then the provider's own
// id. The same provider product always gives the same list.
export function importedProductKeys(product: ProviderCatalogProductDetails): string[] {
  const fromId = slug(product.externalProductId);
  const base = slug(product.name) || fromId;
  if (base === '') {
    return [];
  }
  const numbered = Array.from({ length: IMPORTED_PRODUCT_KEY_ATTEMPTS - 1 }, (_, index) => {
    const suffix = `-${index + 2}`;
    return `${base.slice(0, IMPORTED_PRODUCT_KEY_MAX_LENGTH - suffix.length).replace(/-+$/, '')}${suffix}`;
  });
  return [...new Set([base, ...numbered, ...(fromId === '' ? [] : [fromId])])];
}
