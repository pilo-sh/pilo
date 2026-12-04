import { keepPreviousData, useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { download, get } from '@/lib/api';
import type { PurchaseStatus } from '@/pages/customers/customers.types';
import { SALES_API, SALES_KEYS } from './sales.constants';
import type {
  SalesCheckout,
  SalesCheckoutCounts,
  SalesCheckoutFilters,
  SalesFilters,
  SalesPage,
  SalesPurchase,
  SalesPurchaseCounts,
  SalesSubscription,
  SalesSubscriptionCounts,
  SalesSubscriptionStatus,
} from './sales.types';

// Every subscription of the instance, newest first, a page at a time, with counts per status for
// the same product and search. The filters stay in the page, never in the URL.
export function useSalesSubscriptions(filters: SalesFilters<SalesSubscriptionStatus>) {
  return useInfiniteQuery({
    queryKey: [...SALES_KEYS.subscriptions, filters],
    queryFn: ({ pageParam }) =>
      get<SalesPage<SalesSubscription, SalesSubscriptionCounts>>(SALES_API.subscriptions, {
        ...filters,
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

// Every purchase of the instance, newest first, a page at a time, with counts per status. A
// refund reads it again (the commerce writes refresh every sales key).
export function useSalesPurchases(filters: SalesFilters<PurchaseStatus>) {
  return useInfiniteQuery({
    queryKey: [...SALES_KEYS.purchases, filters],
    queryFn: ({ pageParam }) =>
      get<SalesPage<SalesPurchase, SalesPurchaseCounts>>(SALES_API.purchases, {
        ...filters,
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

// Every checkout of the instance, newest first, a page at a time, with counts per status for the
// same search. Read only: a checkout changes at the payment provider.
export function useSalesCheckouts(filters: SalesCheckoutFilters) {
  return useInfiniteQuery({
    queryKey: [...SALES_KEYS.checkouts, filters],
    queryFn: ({ pageParam }) =>
      get<SalesPage<SalesCheckout, SalesCheckoutCounts>>(SALES_API.checkouts, {
        ...filters,
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

// The list as a CSV file, with the same filters, downloaded by the browser.
export function useSalesExport(list: keyof typeof SALES_API) {
  return useMutation({
    mutationFn: (filters: SalesFilters<string> | SalesCheckoutFilters) =>
      download(`${SALES_API[list]}/export`, { ...filters }),
  });
}
