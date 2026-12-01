import { useMutation, useQuery } from '@tanstack/react-query';
import { del, get, patch, post, put } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import {
  CATALOG_API,
  GROUPS_QUERY_KEY,
  MARKETS_QUERY_KEY,
  OFFERS_QUERY_KEY,
  PRICE_MAPPINGS_QUERY_KEY,
  SETTINGS_QUERY_KEY,
} from './catalog.constants';
import type {
  CatalogGroup,
  CatalogMarket,
  CatalogOffer,
  CatalogPrice,
  CatalogRevision,
  CatalogSettings,
  CatalogSettingsInput,
  GroupEditInput,
  GroupInput,
  Items,
  MarketEditInput,
  MarketInput,
  MigrationInput,
  MigrationResult,
  OfferEditInput,
  OfferInput,
  PriceInput,
  PriceMapping,
  PublishedRevision,
  RevisionInput,
  TranslationInput,
} from './catalog.types';

// The catalog's reads and writes: read by every role, written by owners and admins. A write
// refreshes what it changed; an offer's page and the offers list share their cache key.

function offerPath(key: string): string {
  return `${CATALOG_API.offers}/${encodeURIComponent(key)}`;
}

function translationPath(offer: string, revision: number, locale: string): string {
  return `${offerPath(offer)}/revisions/${revision}/translations/${encodeURIComponent(locale)}`;
}

function refreshOffers(): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: OFFERS_QUERY_KEY });
}

// Keeps an offer just answered, so its page shows it without waiting for the read.
function keepOffer(offer: CatalogOffer): Promise<void> {
  queryClient.setQueryData([...OFFERS_QUERY_KEY, offer.key], offer);
  return refreshOffers();
}

export function useOffers() {
  return useQuery({
    queryKey: OFFERS_QUERY_KEY,
    queryFn: () => get<Items<CatalogOffer>>(CATALOG_API.offers).then((answer) => answer.items),
  });
}

export function useOffer(key: string) {
  return useQuery({
    queryKey: [...OFFERS_QUERY_KEY, key],
    queryFn: () => get<CatalogOffer>(offerPath(key)),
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

// The offer is live once created, with revision 1; its prices come afterwards.
export function useCreateOffer() {
  return useMutation({
    mutationFn: (input: OfferInput) => post<CatalogOffer>(CATALOG_API.offers, input),
    onSuccess: keepOffer,
  });
}

// Renamed, moved to another group (while never sold), stopped or offered again.
export function useUpdateOffer(key: string) {
  return useMutation({
    mutationFn: (input: OfferEditInput) => patch<CatalogOffer>(offerPath(key), input),
    onSuccess: keepOffer,
  });
}

// Only an offer never sold is deleted (OFFER_IN_USE otherwise).
export function useDeleteOffer(key: string) {
  return useMutation({
    mutationFn: () => del<void>(offerPath(key)),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: [...OFFERS_QUERY_KEY, key] });
      return refreshOffers();
    },
  });
}

// A new price, live at once; a price never changes afterwards.
export function useAddPrice(key: string) {
  return useMutation({
    mutationFn: (input: PriceInput) => post<CatalogPrice>(`${offerPath(key)}/prices`, input),
    onSuccess: refreshOffers,
  });
}

// A withdrawn price stays with its subscriptions.
export function useSetPriceActive() {
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      patch<CatalogPrice>(`${CATALOG_API.prices}/${encodeURIComponent(id)}`, { active }),
    onSuccess: refreshOffers,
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
      const revision = await post<CatalogRevision>(`${offerPath(key)}/revisions`, input);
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
    onSettled: refreshOffers,
  });
}

// Customers of some revisions move to another one, now or at the end of each period.
export function useMigrateRevision(key: string) {
  return useMutation({
    mutationFn: ({ to, fromRevisions, effective }: MigrationInput) =>
      post<MigrationResult>(`${offerPath(key)}/revisions/${to}/migrate`, {
        fromRevisions,
        effective,
      }),
    onSuccess: refreshOffers,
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
    onSuccess: refreshOffers,
  });
}

export function useRemoveTranslation(key: string) {
  return useMutation({
    mutationFn: ({ revision, locale }: { revision: number; locale: string }) =>
      del<void>(translationPath(key, revision, locale)),
    onSuccess: refreshOffers,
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

// Renamed, or (one-at-a-time groups) given another default offer.
export function useUpdateGroup(key: string) {
  return useMutation({
    mutationFn: (input: GroupEditInput) =>
      patch<CatalogGroup>(`${CATALOG_API.groups}/${encodeURIComponent(key)}`, input),
    onSuccess: refreshGroups,
  });
}

// Only an empty group is deleted (OFFER_GROUP_IN_USE otherwise).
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
