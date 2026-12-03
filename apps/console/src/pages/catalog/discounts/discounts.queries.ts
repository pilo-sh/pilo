import { useMutation, useQuery } from '@tanstack/react-query';
import { get, patch, post } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { DISCOUNTS_API, DISCOUNTS_KEY, PROMOTION_CODES_API } from './discounts.constants';
import type {
  Discount,
  DiscountEditInput,
  DiscountInput,
  PromotionCode,
  PromotionCodeEditInput,
  PromotionCodeInput,
} from './discounts.types';

// Discounts and their promotion codes (ADR-017): read by every role, written by owners and
// admins. A discount's answer embeds its codes, so a code's write reads its discount again.

function discountPath(id: string): string {
  return `${DISCOUNTS_API}/${encodeURIComponent(id)}`;
}

function codePath(id: string): string {
  return `${PROMOTION_CODES_API}/${encodeURIComponent(id)}`;
}

function discountKey(id: string) {
  return [...DISCOUNTS_KEY, id] as const;
}

// Keeps a discount just answered, so its page shows it without waiting, and reads the list again.
function keep(discount: Discount): Promise<void> {
  queryClient.setQueryData(discountKey(discount.id), discount);
  return queryClient.invalidateQueries({ queryKey: DISCOUNTS_KEY, exact: true });
}

function refreshDiscount(code: PromotionCode): Promise<void> {
  return queryClient
    .invalidateQueries({ queryKey: discountKey(code.discountId) })
    .then(() => queryClient.invalidateQueries({ queryKey: DISCOUNTS_KEY, exact: true }));
}

export function useDiscounts() {
  return useQuery({
    queryKey: DISCOUNTS_KEY,
    queryFn: () => get<{ items: Discount[] }>(DISCOUNTS_API).then((answer) => answer.items),
  });
}

export function useDiscount(id: string) {
  return useQuery({
    queryKey: discountKey(id),
    queryFn: () => get<Discount>(discountPath(id)),
  });
}

export function useCreateDiscount() {
  return useMutation({
    mutationFn: (input: DiscountInput) => post<Discount>(DISCOUNTS_API, input),
    onSuccess: keep,
  });
}

export function useUpdateDiscount(id: string) {
  return useMutation({
    mutationFn: (input: DiscountEditInput) => patch<Discount>(discountPath(id), input),
    onSuccess: keep,
  });
}

export function useArchiveDiscount(id: string) {
  return useMutation({
    mutationFn: () => post<Discount>(`${discountPath(id)}/archive`),
    onSuccess: keep,
  });
}

export function useCreatePromotionCode(discountId: string) {
  return useMutation({
    mutationFn: (input: PromotionCodeInput) =>
      post<PromotionCode>(`${discountPath(discountId)}/codes`, input),
    onSuccess: refreshDiscount,
  });
}

export function useUpdatePromotionCode(id: string) {
  return useMutation({
    mutationFn: (input: PromotionCodeEditInput) => patch<PromotionCode>(codePath(id), input),
    onSuccess: refreshDiscount,
  });
}

export function useArchivePromotionCode() {
  return useMutation({
    mutationFn: (id: string) => post<PromotionCode>(`${codePath(id)}/archive`),
    onSuccess: refreshDiscount,
  });
}
