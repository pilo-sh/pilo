import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { CATALOG_QUERY_KEY } from '@/pages/catalog/catalog.constants';
import { del, get, post, put } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import {
  BILLING_API,
  BILLING_QUERY_KEYS,
  PROVIDER_CATALOG_PAGE_SIZE,
  WEBHOOK_RETRY_REFRESH_MS,
} from './payments.constants';
import type {
  BillingProvider,
  BillingProviderInput,
  BillingSettings,
  BillingSettingsInput,
  CatalogMarketSummary,
  CatalogProductSummary,
  ItemsAnswer,
  PaymentConnection,
  PriceMapping,
  ProductTaxCodes,
  ImportReport,
  ProviderCatalogImportInput,
  ProviderCatalogPage,
  PublicationReport,
  RetiredPaymentConnection,
  TaxSettings,
  TaxSettingsInput,
  WebhookEvent,
  WebhookEventStatus,
} from './payments.types';

// The instance's payment provider, its connections, price links, webhook inbox and billing
// policies (libs/domains/billing): read by every role, changed by owners and admins.

export function useBillingProvider() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.provider,
    queryFn: () => get<BillingProvider>(BILLING_API.provider),
  });
}

// Every connection, newest first, with what still uses it.
export function usePaymentConnections() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.connections,
    queryFn: () =>
      get<ItemsAnswer<PaymentConnection>>(BILLING_API.connections).then((answer) => answer.items),
  });
}

// Connecting (or replacing the key) changes the active connection, so its price links too.
function afterConnectionChange() {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.provider }),
    queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.connections }),
    queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.prices }),
    // A new connection starts without tax handling.
    queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.tax }),
    queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.productTaxCodes }),
  ]);
}

// One key: the API checks it with the provider and registers the webhook endpoint.
export function useConnectProvider() {
  return useMutation({
    mutationFn: (input: BillingProviderInput) => put<BillingProvider>(BILLING_API.provider, input),
    onSuccess: afterConnectionChange,
  });
}

// Stops new payments (ADR-016): customers who already pay keep this account.
export function useDisconnectProvider() {
  return useMutation({
    mutationFn: () => del<void>(BILLING_API.provider),
    onSuccess: afterConnectionChange,
  });
}

// A disconnected connection nothing uses: the API deletes the endpoint it created and forgets the
// key. The list is read again either way (a refusal may mean a customer started using it).
export function useRetireConnection() {
  return useMutation({
    mutationFn: (id: string) =>
      post<RetiredPaymentConnection>(`${BILLING_API.connections}/${encodeURIComponent(id)}/retire`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.connections }),
  });
}

export function usePriceMappings() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.prices,
    queryFn: () => get<ItemsAnswer<PriceMapping>>(BILLING_API.prices).then((a) => a.items),
  });
}

export function useCatalogProducts() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.catalogProducts,
    queryFn: () =>
      get<ItemsAnswer<CatalogProductSummary>>(BILLING_API.catalogProducts).then((a) => a.items),
  });
}

export function useCatalogMarkets() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.catalogMarkets,
    queryFn: () =>
      get<ItemsAnswer<CatalogMarketSummary>>(BILLING_API.catalogMarkets).then((a) => a.items),
  });
}

function pricePath(priceId: string): string {
  return `${BILLING_API.prices}/${encodeURIComponent(priceId)}`;
}

// The API checks the provider's price says the same as the catalog price.
export function useLinkPrice() {
  return useMutation({
    mutationFn: (input: { priceId: string; externalPriceId: string }) =>
      put<PriceMapping>(pricePath(input.priceId), { externalPriceId: input.externalPriceId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.prices }),
  });
}

// The price can no longer be paid; admins can still assign it.
export function useUnlinkPrice() {
  return useMutation({
    mutationFn: (priceId: string) => del<void>(pricePath(priceId)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.prices }),
  });
}

// The 100 most recent events, all or of one status.
export function useWebhookEvents(status?: WebhookEventStatus) {
  return useQuery({
    queryKey: [...BILLING_QUERY_KEYS.webhookEvents, status ?? 'ALL'],
    queryFn: () =>
      get<ItemsAnswer<WebhookEvent>>(BILLING_API.webhookEvents, { status }).then((a) => a.items),
  });
}

function refreshWebhookEvents() {
  return queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.webhookEvents });
}

// Queues a failed event again (#469). The API answers at once with the event still FAILED; the
// inbox is read again a moment later, when the worker has handled it. A refusal (gone, or no
// longer failed) reads it at once.
export function useRetryWebhookEvent() {
  return useMutation({
    mutationFn: (id: string) =>
      post<WebhookEvent>(`${BILLING_API.webhookEvents}/${encodeURIComponent(id)}/retry`),
    onSuccess: () => {
      setTimeout(() => void refreshWebhookEvents(), WEBHOOK_RETRY_REFRESH_MS);
    },
    onError: () => refreshWebhookEvents(),
  });
}

export function useBillingSettings() {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.settings,
    queryFn: () => get<BillingSettings>(BILLING_API.settings),
  });
}

export function useSaveBillingSettings() {
  return useMutation({
    mutationFn: (input: BillingSettingsInput) => put<BillingSettings>(BILLING_API.settings, input),
    onSuccess: (settings) => queryClient.setQueryData(BILLING_QUERY_KEYS.settings, settings),
  });
}

// Publishing creates the provider's product and price from the catalog price (docs/BILLING.md
// § 5.12): the links are read again, and the tax setting's conflicts with them.
function afterPublication() {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.prices }),
    queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.tax }),
  ]);
}

export function usePublishPrice() {
  return useMutation({
    mutationFn: (priceId: string) => post<PriceMapping>(`${pricePath(priceId)}/publish`),
    onSettled: afterPublication,
  });
}

// Every active price of the active products not published yet, or one product's: each answers
// its own outcome, the others go on.
export function usePublishCatalog() {
  return useMutation({
    mutationFn: (productId?: string) =>
      post<PublicationReport>(BILLING_API.publish, productId ? { productId } : {}),
    onSettled: afterPublication,
  });
}

// The active connection's tax setting: only once a provider is connected.
export function useTaxSettings(enabled: boolean) {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.tax,
    queryFn: () => get<TaxSettings>(BILLING_API.tax),
    enabled,
  });
}

export function useSaveTaxSettings() {
  return useMutation({
    mutationFn: (input: TaxSettingsInput) => put<TaxSettings>(BILLING_API.tax, input),
    onSuccess: (settings, input) => {
      queryClient.setQueryData(BILLING_QUERY_KEYS.tax, settings);
      if (input.republish)
        void queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.prices });
    },
  });
}

export function useProductTaxCodes(enabled: boolean) {
  return useQuery({
    queryKey: BILLING_QUERY_KEYS.productTaxCodes,
    queryFn: () => get<ProductTaxCodes>(BILLING_API.productTaxCodes),
    enabled,
  });
}

// The code every published product without its own gets, or one product's: null removes it.
export function useSaveTaxCode() {
  return useMutation({
    mutationFn: (input: { productId?: string; taxCode: string | null }) =>
      put<ProductTaxCodes>(
        input.productId
          ? `${BILLING_API.productTaxCodes}/products/${encodeURIComponent(input.productId)}`
          : `${BILLING_API.productTaxCodes}/default`,
        { taxCode: input.taxCode },
      ),
    onSuccess: (codes) => queryClient.setQueryData(BILLING_QUERY_KEYS.productTaxCodes, codes),
  });
}

// The provider's own products and prices, newest first, a page at a time: read only while the
// import sheet is open, so each page's calls to the provider are made on demand.
export function useProviderCatalog(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: BILLING_QUERY_KEYS.providerCatalog,
    queryFn: ({ pageParam }) =>
      get<ProviderCatalogPage>(BILLING_API.providerCatalog, {
        cursor: pageParam,
        limit: PROVIDER_CATALOG_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    enabled,
  });
}

// Imports the chosen prices: catalog products and prices are created, already linked. A run
// stopped half way kept what it imported: the lists are read again either way.
export function useImportProviderCatalog() {
  return useMutation({
    mutationFn: (input: ProviderCatalogImportInput) =>
      post<ImportReport>(BILLING_API.providerCatalogImport, input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: BILLING_QUERY_KEYS.all }),
        queryClient.invalidateQueries({ queryKey: CATALOG_QUERY_KEY }),
      ]),
  });
}
