import { useMutation, useQuery } from '@tanstack/react-query';
import { consoleBasename } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { ApiError, api, get, setApplication, setCsrfToken } from '@/lib/api';
import { queryClient } from '@/lib/query-client.constants';
import {
  CONSOLE_API,
  ME_API,
  PASSWORD_API,
  SESSION_API,
  SESSION_EXCHANGE_API,
  SETUP_API,
} from '@/lib/api.constants';
import {
  PlatformError,
  currentAccount,
  openConsoleSession,
  signOut as signOutOfPlatform,
} from '@/platform/platform';
import type { PlatformAccount } from '@/platform/platform.types';
import {
  CONSOLE_SETTINGS_QUERY_KEY,
  KEPT_QUERY_KEYS,
  ME_QUERY_KEY,
  PLATFORM_ACCOUNT_QUERY_KEY,
  SESSION_QUERY_KEY,
  SETUP_QUERY_KEY,
} from './session.constants';
import type {
  AdminApplication,
  AdminMe,
  ConsoleSession,
  ConsoleSettings,
  SetupInput,
} from './session.types';

// The console's session (ADR-015 § 4): the cookie is HttpOnly, so the console only knows whom it
// belongs to by asking the API.

// The application the console is open on, chosen from the address before the pages mount; every
// admin call then names it. Its role is read again from GET /v1/admin/me whenever that is.
let entered: AdminApplication | undefined;

// Drops every read that depends on who is signed in, when the person changes. The session's query
// stays so that whoever watches it (the console's root) hears the new answer: clearing it would
// leave them on the old one.
function forgetOtherQueries(): void {
  queryClient.removeQueries({
    predicate: (query) => !KEPT_QUERY_KEYS.includes(String(query.queryKey[0])),
  });
  queryClient.getMutationCache().clear();
}

function remember(session: ConsoleSession | null): ConsoleSession | null {
  setCsrfToken(session?.csrfToken);
  if (session === null) {
    entered = undefined;
    setApplication(undefined);
  }
  queryClient.setQueryData(SESSION_QUERY_KEY, session);
  return session;
}

function loadSettings(): Promise<ConsoleSettings> {
  return get<ConsoleSettings>(CONSOLE_API);
}

// The console's settings, read once (public, before any session): whether it has a cloud mode.
export function useConsoleSettings() {
  return useQuery({
    queryKey: CONSOLE_SETTINGS_QUERY_KEY,
    queryFn: loadSettings,
    staleTime: Infinity,
    retry: 1,
  });
}

// The platform's address in cloud mode, null otherwise (and while the settings are unknown).
export function usePlatformUrl(): string | null {
  return useConsoleSettings().data?.platformUrl ?? null;
}

// The same outside React. Settings that cannot be read leave the console as self-hosted: its own
// sign-in keeps working.
async function platformUrl(): Promise<string | null> {
  try {
    const settings = await queryClient.fetchQuery({
      queryKey: CONSOLE_SETTINGS_QUERY_KEY,
      queryFn: loadSettings,
      staleTime: Infinity,
    });
    return settings.platformUrl;
  } catch {
    return null;
  }
}

// Cloud mode (ADR-022 § 4). The platform authenticates the developer and keeps their session; the
// instance only knows a principal for them, once they own or share an application.

// The developer signed in to the platform. Without a session on the instance, it is written only
// once the platform was asked to open one (rememberPlatformAccount): a developer known here and
// not signed in to the instance has no application yet, and creates one. Signed in to the
// instance, a page that needs the developer asks the platform.
export function usePlatformAccount() {
  const base = usePlatformUrl();
  const signedIn = Boolean(useSession().data);
  return useQuery({
    queryKey: PLATFORM_ACCOUNT_QUERY_KEY,
    queryFn: () => (base ? currentAccount(base) : null),
    enabled: Boolean(base) && signedIn,
    staleTime: Infinity,
    retry: false,
  });
}

export function rememberPlatformAccount(account: PlatformAccount | null): void {
  queryClient.setQueryData(PLATFORM_ACCOUNT_QUERY_KEY, account);
}

// The one-time token the platform answers for its signed-in developer, exchanged at once for the
// instance's session (POST /v1/admin/session/exchange): it is kept nowhere, neither in storage nor
// in an address. Null when the developer has no application yet: the instance does not know them.
async function exchangePlatformSession(base: string): Promise<ConsoleSession | null> {
  let token: string;
  try {
    token = await openConsoleSession(base);
  } catch (error) {
    if (error instanceof PlatformError && error.reason === 'no_application') return null;
    throw error;
  }
  return api<ConsoleSession>('POST', SESSION_EXCHANGE_API, { token });
}

// Signs the platform's developer in to the instance. False when they have no application yet.
export async function enterWithPlatform(base: string, account: PlatformAccount): Promise<boolean> {
  const session = await exchangePlatformSession(base);
  if (session) {
    forgetOtherQueries();
    remember(session);
  }
  // After the session: a developer known without one is sent to create an application.
  rememberPlatformAccount(account);
  return session !== null;
}

// The same without telling the console: for a page that then loads the console again.
export async function openInstanceSession(base: string): Promise<void> {
  if (!(await exchangePlatformSession(base))) {
    throw new PlatformError({ reason: 'no_application' });
  }
}

// Without a session on the instance, in cloud mode: the platform may hold the developer's, and
// opens the instance's. A platform out of reach leaves the visitor signed out: the sign-in page
// says so when they try.
async function loadPlatformSession(): Promise<ConsoleSession | null> {
  const base = await platformUrl();
  if (!base) return remember(null);
  try {
    const account = await currentAccount(base);
    const session = account ? await exchangePlatformSession(base) : null;
    remember(session);
    rememberPlatformAccount(account);
    return session;
  } catch {
    return remember(null);
  }
}

async function loadSession(): Promise<ConsoleSession | null> {
  try {
    return remember(await get<ConsoleSession>(SESSION_API));
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  return loadPlatformSession();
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

// Whether the signed-in person has a password here to change (not a developer the platform signs
// in).
export function usePasswordSignIn(): boolean {
  return useMe(true).data?.passwordSignIn !== false;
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
      forgetOtherQueries();
      remember(session);
    },
  });
}

export function useCompleteSetup() {
  return useMutation({
    mutationFn: (input: SetupInput) => api<ConsoleSession>('POST', SETUP_API, input),
    onSuccess: (session) => {
      forgetOtherQueries();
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

// Signing out leaves the application's address for the console's sign-in page, outside any
// application, so the next sign-in starts afresh. In cloud mode the platform's session ends too,
// after the instance's: otherwise the sign-in page would sign the developer straight back in.
export async function signOut(): Promise<void> {
  const base = await platformUrl();
  try {
    if (queryClient.getQueryData(SESSION_QUERY_KEY)) await api('DELETE', SESSION_API);
  } catch {
    // Already ended, or out of reach: this console forgets the session either way.
  }
  if (base) {
    try {
      await signOutOfPlatform(base);
    } catch {
      // The same for the platform's.
    }
    rememberPlatformAccount(null);
  }
  window.history.replaceState(null, '', `${consoleBasename()}${ROUTES.signIn}`);
  forgetOtherQueries();
  remember(null);
}

// A 401 on any call: the session ended elsewhere. What was known of the platform's developer is
// dropped with it: the sign-in page asks again.
export function sessionEnded(): void {
  queryClient.removeQueries({ queryKey: PLATFORM_ACCOUNT_QUERY_KEY });
  forgetOtherQueries();
  remember(null);
}
