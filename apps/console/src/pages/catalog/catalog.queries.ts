import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { del, get, patch, post, put } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import {
  CATALOG_API,
  GROUPS_QUERY_KEY,
  MARKETS_QUERY_KEY,
  PRODUCTS_QUERY_KEY,
  PRICE_MAPPINGS_QUERY_KEY,
  SETTINGS_QUERY_KEY,
} from './catalog.constants';
import type {
  CatalogGroup,
  CatalogMarket,
  CatalogPrice,
  CatalogProduct,
  CatalogRevision,
  CatalogSettings,
  CatalogSettingsInput,
  GroupEditInput,
  GroupInput,
  Items,
  MarketEditInput,
  MarketInput,
  PriceEditInput,
  ProductCustomers,
  MigrationInput,
  MigrationPreview,
  MigrationResult,
  PriceInput,
  PriceMapping,
  ProductEditInput,
  ProductInput,
  PublishedRevision,
  RevisionInput,
  TranslationInput,
} from './catalog.types';

// The catalog's reads and writes: read by every role, written by owners and admins. A write
// refreshes what it changed; a product's page and the products list share their cache key.

function productPath(key: string): string {
  return `${CATALOG_API.products}/${encodeURIComponent(key)}`;
}

function translationPath(product: string, revision: number, locale: string): string {
  return `${productPath(product)}/revisions/${revision}/translations/${encodeURIComponent(locale)}`;
}

function refreshProducts(): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY });
}

// Keeps a product just answered, so its page shows it without waiting for the read.
function keepProduct(product: CatalogProduct): Promise<void> {
  queryClient.setQueryData([...PRODUCTS_QUERY_KEY, product.key], product);
  return refreshProducts();
}

export function useProducts() {
  return useQuery({
    queryKey: PRODUCTS_QUERY_KEY,
    queryFn: () => get<Items<CatalogProduct>>(CATALOG_API.products).then((answer) => answer.items),
  });
}

export function useProduct(key: string) {
  return useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, key],
    queryFn: () => get<CatalogProduct>(productPath(key)),
  });
}

// Who holds the product, by revision and by price; refreshed with the products.
export function useProductCustomers(key: string) {
  return useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, key, 'customers'],
    queryFn: () => get<ProductCustomers>(`${productPath(key)}/customers`),
  });
}

export function useGroups() {
  return useQuery({
    queryKey: GROUPS_QUERY_KEY,
    queryFn: () => get<Items<CatalogGroup>>(CATALOG_API.groups).then((answer) => answer.items),
  });
}

export function useMarkets() {
  return useQuery({
    queryKey: MARKETS_QUERY_KEY,
    queryFn: () => get<Items<CatalogMarket>>(CATALOG_API.markets).then((answer) => answer.items),
  });
}

export function useCatalogSettings() {
  return useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: () => get<CatalogSettings>(CATALOG_API.settings),
  });
}

// The provider links of the catalog's prices: a price without one cannot be paid.
export function usePriceMappings() {
  return useQuery({
    queryKey: PRICE_MAPPINGS_QUERY_KEY,
    queryFn: () =>
      get<Items<PriceMapping>>(CATALOG_API.priceMappings).then((answer) => answer.items),
  });
}

// The product is live once created, with revision 1; its prices come afterwards.
export function useCreateProduct() {
  return useMutation({
    mutationFn: (input: ProductInput) => post<CatalogProduct>(CATALOG_API.products, input),
    onSuccess: keepProduct,
  });
}

// Renamed, moved to another group (while never sold), stopped or offered again.
export function useUpdateProduct(key: string) {
  return useMutation({
    mutationFn: (input: ProductEditInput) => patch<CatalogProduct>(productPath(key), input),
    onSuccess: keepProduct,
  });
}

// Only a product never sold is deleted (PRODUCT_IN_USE otherwise).
export function useDeleteProduct(key: string) {
  return useMutation({
    mutationFn: () => del<void>(productPath(key)),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: [...PRODUCTS_QUERY_KEY, key] });
      return refreshProducts();
    },
  });
}

// A new price, live at once; a price never changes afterwards.
export function useAddPrice(key: string) {
  return useMutation({
    mutationFn: (input: PriceInput) => post<CatalogPrice>(`${productPath(key)}/prices`, input),
    onSuccess: refreshProducts,
  });
}

// A withdrawn price stays with its subscriptions.
export function useSetPriceActive() {
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      patch<CatalogPrice>(`${CATALOG_API.prices}/${encodeURIComponent(id)}`, { active }),
    onSuccess: refreshProducts,
  });
}

// What changes on a price: its trial (later sales only) and its metadata, which replaces the old.
export function useUpdatePrice() {
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: PriceEditInput }) =>
      patch<CatalogPrice>(`${CATALOG_API.prices}/${encodeURIComponent(id)}`, input),
    onSuccess: refreshProducts,
  });
}

// The next revision, offered to new customers at once. With `copyFrom`, that revision's
// translations are copied to the new one (each revision has its own): the count of those not
// copied comes back.
export function usePublishRevision(key: string) {
  return useMutation({
    mutationFn: async ({
      input,
      copyFrom,
    }: {
      input: RevisionInput;
      copyFrom?: CatalogRevision;
    }): Promise<PublishedRevision> => {
      const revision = await post<CatalogRevision>(`${productPath(key)}/revisions`, input);
      const copies = await Promise.allSettled(
        (copyFrom?.translations ?? []).map(
          ({ locale, name, shortDescription, description, highlights }) =>
            put(translationPath(key, revision.number, locale), {
              name,
              shortDescription,
              description,
              highlights,
            }),
        ),
      );
      return {
        revision,
        notCopied: copies.filter((copy) => copy.status === 'rejected').length,
      };
    },
    onSettled: refreshProducts,
  });
}

// Customers of some revisions move to another one, now or at the end of each period.
export function useMigrateRevision(key: string) {
  return useMutation({
    mutationFn: ({ to, fromRevisions, effective }: MigrationInput) =>
      post<MigrationResult>(`${productPath(key)}/revisions/${to}/migrate`, {
        fromRevisions,
        effective,
      }),
    onSuccess: refreshProducts,
  });
}

// What moving these revisions' customers would do, read again as the choice changes; nothing is
// written. Off until a revision is chosen.
export function useMigrationPreview(key: string, input: MigrationInput) {
  return useQuery({
    queryKey: [...PRODUCTS_QUERY_KEY, key, 'migration-preview', input],
    queryFn: () =>
      post<MigrationPreview>(`${productPath(key)}/revisions/${input.to}/migrate/preview`, {
        fromRevisions: input.fromRevisions,
        effective: input.effective,
      }),
    enabled: input.fromRevisions.length > 0,
    placeholderData: keepPreviousData,
  });
}

// A revision's description in a language, written or corrected (no new revision needed).
export function useSaveTranslation(key: string) {
  return useMutation({
    mutationFn: ({
      revision,
      locale,
      input,
    }: {
      revision: number;
      locale: string;
      input: TranslationInput;
    }) => put(translationPath(key, revision, locale), input),
    onSuccess: refreshProducts,
  });
}

export function useRemoveTranslation(key: string) {
  return useMutation({
    mutationFn: ({ revision, locale }: { revision: number; locale: string }) =>
      del<void>(translationPath(key, revision, locale)),
    onSuccess: refreshProducts,
  });
}

function refreshGroups(): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: GROUPS_QUERY_KEY });
}

export function useCreateGroup() {
  return useMutation({
    mutationFn: (input: GroupInput) => post<CatalogGroup>(CATALOG_API.groups, input),
    onSuccess: refreshGroups,
  });
}

// Renamed, or (one-at-a-time groups) given another default product.
export function useUpdateGroup(key: string) {
  return useMutation({
    mutationFn: (input: GroupEditInput) =>
      patch<CatalogGroup>(`${CATALOG_API.groups}/${encodeURIComponent(key)}`, input),
    onSuccess: refreshGroups,
  });
}

// Only an empty group is deleted (PRODUCT_GROUP_IN_USE otherwise).
export function useDeleteGroup() {
  return useMutation({
    mutationFn: (key: string) => del<void>(`${CATALOG_API.groups}/${encodeURIComponent(key)}`),
    onSuccess: () =>
      Promise.all([
        refreshGroups(),
        queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY }),
      ]),
  });
}

function refreshMarkets(): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: MARKETS_QUERY_KEY });
}

export function useCreateMarket() {
  return useMutation({
    mutationFn: (input: MarketInput) => post<CatalogMarket>(CATALOG_API.markets, input),
    onSuccess: refreshMarkets,
  });
}

// Renamed, its countries changed, deactivated or offered again; never deleted.
export function useUpdateMarket(key: string) {
  return useMutation({
    mutationFn: (input: MarketEditInput) =>
      patch<CatalogMarket>(`${CATALOG_API.markets}/${encodeURIComponent(key)}`, input),
    onSuccess: refreshMarkets,
  });
}

export function useSaveCatalogSettings() {
  return useMutation({
    mutationFn: (input: CatalogSettingsInput) => put<CatalogSettings>(CATALOG_API.settings, input),
    onSuccess: (settings) => {
      queryClient.setQueryData(SETTINGS_QUERY_KEY, settings);
    },
  });
}
