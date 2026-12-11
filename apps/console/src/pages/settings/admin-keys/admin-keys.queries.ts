import { useMutation, useQuery } from '@tanstack/react-query';
import { del, get, post } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { ADMIN_KEYS_API, ADMIN_KEYS_KEY } from './admin-keys.constants';
import type { AdminKey, CreateAdminKeyInput, CreatedAdminKey } from './admin-keys.types';

// The application's admin API keys (ADR-024), from a console session only: listed, created and
// revoked by owners and admins. A created key's secret is only in the answer: never cached.

export function useAdminKeys() {
  return useQuery({
    queryKey: ADMIN_KEYS_KEY,
    queryFn: () => get<{ items: AdminKey[] }>(ADMIN_KEYS_API).then((answer) => answer.items),
  });
}

export function useCreateAdminKey() {
  return useMutation({
    mutationFn: (input: CreateAdminKeyInput) => post<CreatedAdminKey>(ADMIN_KEYS_API, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_KEYS_KEY }),
  });
}

export function useRevokeAdminKey() {
  return useMutation({
    mutationFn: (id: string) => del<void>(`${ADMIN_KEYS_API}/${encodeURIComponent(id)}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_KEYS_KEY }),
  });
}
