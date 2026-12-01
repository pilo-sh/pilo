import { useMutation, useQuery } from '@tanstack/react-query';
import { del, get, put } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { IDENTITY_API, IDENTITY_QUERY_KEYS } from './identity.constants';
import type {
  IdentitySettings,
  IdentitySettingsInput,
  OAuthProvider,
  OAuthProviderInput,
} from './identity.types';

function providerPath(id: string) {
  return `${IDENTITY_API.providers}/${encodeURIComponent(id)}`;
}

// The instance's sign-in settings: read by every role, changed by owners and admins.
export function useIdentitySettings() {
  return useQuery({
    queryKey: IDENTITY_QUERY_KEYS.settings,
    queryFn: () => get<IdentitySettings>(IDENTITY_API.settings),
  });
}

export function useOAuthProviders() {
  return useQuery({
    queryKey: IDENTITY_QUERY_KEYS.providers,
    queryFn: () => get<{ items: OAuthProvider[] }>(IDENTITY_API.providers).then((r) => r.items),
  });
}

export function useSaveIdentitySettings() {
  return useMutation({
    mutationFn: (input: IdentitySettingsInput) =>
      put<IdentitySettings>(IDENTITY_API.settings, input),
    onSuccess: (settings) => queryClient.setQueryData(IDENTITY_QUERY_KEYS.settings, settings),
  });
}

// Adds or changes a provider under its id.
export function useConfigureProvider() {
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: OAuthProviderInput }) =>
      put<OAuthProvider>(providerPath(id), input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: IDENTITY_QUERY_KEYS.providers }),
  });
}

// People can no longer sign in with it; accounts keep their link.
export function useRemoveProvider() {
  return useMutation({
    mutationFn: (id: string) => del<void>(providerPath(id)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: IDENTITY_QUERY_KEYS.providers }),
  });
}
