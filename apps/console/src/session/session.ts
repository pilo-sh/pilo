import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, api, get, setApplication, setCsrfToken } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import { ME_API, PASSWORD_API, SESSION_API, SETUP_API } from '@/lib/api.constants';
import { ME_QUERY_KEY, SESSION_QUERY_KEY, SETUP_QUERY_KEY } from './session.constants';
import type { AdminApplication, AdminMe, ConsoleSession, SetupInput } from './session.types';

// The console's session (ADR-015 § 4): the cookie is HttpOnly, so the console only knows whom it
// belongs to by asking the API.

// The application the console is open on, chosen from the address before the pages mount; every
// admin call then names it. Its role is read again from GET /v1/admin/me whenever that is.
let entered: AdminApplication | undefined;

function remember(session: ConsoleSession | null): ConsoleSession | null {
  setCsrfToken(session?.csrfToken);
  if (session === null) {
    entered = undefined;
    setApplication(undefined);
  }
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

// The applications the signed-in person administers, read once the session is known.
export function useMe(enabled: boolean) {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: () => get<AdminMe>(ME_API),
    enabled,
    staleTime: Infinity,
  });
}

export function enterApplication(application: AdminApplication): void {
  entered = application;
  setApplication(application.id);
}

// The open application as the latest GET /v1/admin/me says, else as it was entered.
function openIn(me: AdminMe | undefined): AdminApplication | undefined {
  return me?.applications.find((one) => one.id === entered?.id) ?? entered;
}

// The open application, outside React (after a change to one's own role).
export function currentApplication(): AdminApplication | undefined {
  return openIn(queryClient.getQueryData<AdminMe>(ME_QUERY_KEY));
}

// The open application: only under the signed-in layout, which enters one first.
export function useApplication(): AdminApplication {
  const application = openIn(useMe(true).data);
  if (!application) throw new Error('useApplication is used before an application is entered');
  return application;
}

// Every application the signed-in person administers, for the switcher.
export function useApplications(): AdminApplication[] {
  return useMe(true).data?.applications ?? [];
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
