import { useMutation, useQuery } from '@tanstack/react-query';
import { del, get, patch, post } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { API_KEYS_API, API_KEYS_KEY } from './api-keys.constants';
import type { ApiKey, CreateApiKeyInput, CreatedApiKey, UpdateApiKeyInput } from './api-keys.types';

// The instance's API keys: listed for every role, created, renamed, rescoped and revoked by owners
// and admins. A
// created key's secret is only in the answer to its creation: it is never cached.

export function useApiKeys() {
  return useQuery({
    queryKey: API_KEYS_KEY,
    queryFn: () => get<{ items: ApiKey[] }>(API_KEYS_API).then((answer) => answer.items),
  });
}

export function useCreateApiKey() {
  return useMutation({
    mutationFn: (input: CreateApiKeyInput) => post<CreatedApiKey>(API_KEYS_API, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: API_KEYS_KEY }),
  });
}

// A key's new name or scopes; it holds the scopes from its next request. Never its secret.
export function useUpdateApiKey() {
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateApiKeyInput) =>
      patch<ApiKey>(`${API_KEYS_API}/${encodeURIComponent(id)}`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: API_KEYS_KEY }),
  });
}

export function useRevokeApiKey() {
  return useMutation({
    mutationFn: (id: string) => del<void>(`${API_KEYS_API}/${encodeURIComponent(id)}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: API_KEYS_KEY }),
  });
}
