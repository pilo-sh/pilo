import { useMutation, useQuery } from '@tanstack/react-query';
import { get, patch, post } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { CHECKOUT_LINKS_API, CHECKOUT_LINKS_KEY } from './checkoutLinks.constants';
import type { CheckoutLink, CheckoutLinkEditInput, CheckoutLinkInput } from './checkoutLinks.types';

// Checkout links: read by every role, written by owners and admins. A write reads the list again.

function linkPath(id: string): string {
  return `${CHECKOUT_LINKS_API}/${encodeURIComponent(id)}`;
}

function refresh(): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: CHECKOUT_LINKS_KEY });
}

export function useCheckoutLinks() {
  return useQuery({
    queryKey: CHECKOUT_LINKS_KEY,
    queryFn: () =>
      get<{ items: CheckoutLink[] }>(CHECKOUT_LINKS_API).then((answer) => answer.items),
  });
}

export function useCreateCheckoutLink() {
  return useMutation({
    mutationFn: (input: CheckoutLinkInput) => post<CheckoutLink>(CHECKOUT_LINKS_API, input),
    onSuccess: refresh,
  });
}

export function useUpdateCheckoutLink(id: string) {
  return useMutation({
    mutationFn: (input: CheckoutLinkEditInput) => patch<CheckoutLink>(linkPath(id), input),
    onSuccess: refresh,
  });
}

export function useArchiveCheckoutLink() {
  return useMutation({
    mutationFn: (id: string) => post<CheckoutLink>(`${linkPath(id)}/archive`),
    onSuccess: refresh,
  });
}
