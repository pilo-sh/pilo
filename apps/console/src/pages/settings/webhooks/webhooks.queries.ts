import { useMutation, useQuery } from '@tanstack/react-query';
import { del, get, patch, post, put } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import {
  WEBHOOK_ENDPOINTS_API,
  WEBHOOK_ENDPOINTS_KEY,
  WEBHOOK_EVENT_TYPES_API,
  WEBHOOK_EVENT_TYPES_KEY,
  WEBHOOK_SETTINGS_API,
  WEBHOOK_SETTINGS_KEY,
} from './webhooks.constants';
import type {
  CreateWebhookEndpointInput,
  UpdateWebhookEndpointInput,
  WebhookEndpoint,
  WebhookEndpointWithSecret,
  WebhookSettings,
} from './webhooks.types';

// The endpoints Platform sends signed events to (ADR-018): read by every role, managed by owners
// and admins. A signing secret is only in the answer to a creation or a rotation: it is never
// cached.

function endpointPath(id: string) {
  return `${WEBHOOK_ENDPOINTS_API}/${encodeURIComponent(id)}`;
}

function endpointKey(id: string) {
  return [...WEBHOOK_ENDPOINTS_KEY, id] as const;
}

// The secret leaves the answer before it reaches the cache.
function withoutSecret({ secret: _secret, ...endpoint }: WebhookEndpointWithSecret) {
  return endpoint;
}

function remember(endpoint: WebhookEndpoint) {
  queryClient.setQueryData(endpointKey(endpoint.id), endpoint);
  return queryClient.invalidateQueries({ queryKey: WEBHOOK_ENDPOINTS_KEY, exact: true });
}

export function useWebhookEventTypes() {
  return useQuery({
    queryKey: WEBHOOK_EVENT_TYPES_KEY,
    queryFn: () => get<{ items: string[] }>(WEBHOOK_EVENT_TYPES_API).then((answer) => answer.items),
    staleTime: Infinity,
  });
}

export function useWebhookEndpoints() {
  return useQuery({
    queryKey: WEBHOOK_ENDPOINTS_KEY,
    queryFn: () =>
      get<{ items: WebhookEndpoint[] }>(WEBHOOK_ENDPOINTS_API).then((answer) => answer.items),
  });
}

export function useWebhookEndpoint(id: string) {
  return useQuery({
    queryKey: endpointKey(id),
    queryFn: () => get<WebhookEndpoint>(endpointPath(id)),
  });
}

export function useCreateWebhookEndpoint() {
  return useMutation({
    mutationFn: (input: CreateWebhookEndpointInput) =>
      post<WebhookEndpointWithSecret>(WEBHOOK_ENDPOINTS_API, input),
    onSuccess: (created) => remember(withoutSecret(created)),
  });
}

export function useUpdateWebhookEndpoint(id: string) {
  return useMutation({
    mutationFn: (input: UpdateWebhookEndpointInput) =>
      patch<WebhookEndpoint>(endpointPath(id), input),
    onSuccess: remember,
  });
}

export function useRotateWebhookSecret(id: string) {
  return useMutation({
    mutationFn: () => post<WebhookEndpointWithSecret>(`${endpointPath(id)}/rotate-secret`),
    onSuccess: (rotated) => remember(withoutSecret(rotated)),
  });
}

export function useDeleteWebhookEndpoint(id: string) {
  return useMutation({
    mutationFn: () => del<void>(endpointPath(id)),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: endpointKey(id) });
      return queryClient.invalidateQueries({ queryKey: WEBHOOK_ENDPOINTS_KEY, exact: true });
    },
  });
}

export function useWebhookSettings() {
  return useQuery({
    queryKey: WEBHOOK_SETTINGS_KEY,
    queryFn: () => get<WebhookSettings>(WEBHOOK_SETTINGS_API),
  });
}

export function useUpdateWebhookSettings() {
  return useMutation({
    mutationFn: (allowPrivateAddresses: boolean) =>
      put<WebhookSettings>(WEBHOOK_SETTINGS_API, { allowPrivateAddresses }),
    onSuccess: (settings) => queryClient.setQueryData(WEBHOOK_SETTINGS_KEY, settings),
  });
}
