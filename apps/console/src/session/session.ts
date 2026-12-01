import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, api, get, setCsrfToken } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { PASSWORD_API, SESSION_API, SETUP_API } from '@/lib/api.constants';
import { SESSION_QUERY_KEY, SETUP_QUERY_KEY } from './session.constants';
import type { ConsoleSession, SetupInput } from './session.types';

// The console's session (ADR-015 § 4): the cookie is HttpOnly, so the console only knows whom it
// belongs to by asking the API.

function remember(session: ConsoleSession | null): ConsoleSession | null {
  setCsrfToken(session?.csrfToken);
  queryClient.setQueryData(SESSION_QUERY_KEY, session);
  return session;
}

async function loadSession(): Promise<ConsoleSession | null> {
  try {
    return remember(await get<ConsoleSession>(SESSION_API));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return remember(null);
    throw error;
  }
}

export function useSession() {
  return useQuery({ queryKey: SESSION_QUERY_KEY, queryFn: loadSession, staleTime: Infinity });
}

// The signed-in admin: only under the signed-in layout, which waits for the session.
export function useAdmin(): ConsoleSession['admin'] {
  const session = queryClient.getQueryData<ConsoleSession | null>(SESSION_QUERY_KEY);
  if (!session) throw new Error('useAdmin is used without a session');
  return session.admin;
}

export function useSetupRequired(enabled: boolean) {
  return useQuery({
    queryKey: SETUP_QUERY_KEY,
    queryFn: () => get<{ required: boolean }>(SETUP_API).then((answer) => answer.required),
    enabled,
    staleTime: Infinity,
  });
}

export function useSignIn() {
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      api<ConsoleSession>('POST', SESSION_API, input),
    onSuccess: (session) => {
      queryClient.clear();
      remember(session);
    },
  });
}

export function useCompleteSetup() {
  return useMutation({
    mutationFn: (input: SetupInput) => api<ConsoleSession>('POST', SETUP_API, input),
    onSuccess: (session) => {
      queryClient.clear();
      remember(session);
    },
  });
}

// The API ends the admin's other sessions; this one stays open.
export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      api<void>('PUT', PASSWORD_API, input),
  });
}

export async function signOut(): Promise<void> {
  try {
    await api('DELETE', SESSION_API);
  } finally {
    queryClient.clear();
    remember(null);
  }
}

// A 401 on any call: the session ended elsewhere.
export function sessionEnded(): void {
  queryClient.clear();
  remember(null);
}
