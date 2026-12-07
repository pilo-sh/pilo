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
  CONSOLE_SIGN_IN_QUERY_KEY,
  ME_QUERY_KEY,
  SESSION_QUERY_KEY,
  SETUP_QUERY_KEY,
  SIGNED_OUT_PARAM,
  SIGN_IN_APP_PARAM,
  SIGN_IN_TOKEN_PARAM,
} from './session.constants';
import type {
  AdminApplication,
  AdminMe,
  ConsoleSession,
  ConsoleSignIn,
  SetupInput,
} from './session.types';

// The console's session (ADR-015 § 4): the cookie is HttpOnly, so the console only knows whom it
// belongs to by asking the API.

// The application the console is open on, chosen from the address before the pages mount; every
// admin call then names it. Its role is read again from GET /v1/admin/me whenever that is.
let entered: AdminApplication | undefined;

// Drops every read but the session's when the person changes. The session's query stays so that
// whoever watches it (the console's root) hears the new answer: clearing it would leave them on the
// old one.
function forgetOtherQueries(): void {
  queryClient.removeQueries({
    predicate: (query) =>
      query.queryKey[0] !== SESSION_QUERY_KEY[0] &&
      query.queryKey[0] !== CONSOLE_SIGN_IN_QUERY_KEY[0],
  });
  queryClient.getMutationCache().clear();
}

// Whether the person signed out here, as opposed to a session that expired or never was.
let signedOutHere = false;

// The application a sign-in link named, and the same once its token was exchanged.
let linkApplication: string | undefined;
let exchangedApplication: string | undefined;

function remember(session: ConsoleSession | null): ConsoleSession | null {
  setCsrfToken(session?.csrfToken);
  exchangedApplication = undefined;
  if (session) signedOutHere = false;
  if (session === null) {
    entered = undefined;
    setApplication(undefined);
  }
  queryClient.setQueryData(SESSION_QUERY_KEY, session);
  return session;
}

// A one-time sign-in token taken from the address, waiting to be exchanged, and whether the last
// one failed (unknown, used, expired or limited: the sign-in page says only that the link expired).
let signInToken: string | undefined;
let signInLinkFailed = false;

// Takes a one-time sign-in token (#325) out of the address before anything else runs, so it stays
// neither in the history nor in a log. The session's first load exchanges it.
export function takeSignInToken(): void {
  const url = new URL(window.location.href);
  const token = url.searchParams.get(SIGN_IN_TOKEN_PARAM);
  if (token === null) return;
  linkApplication = url.searchParams.get(SIGN_IN_APP_PARAM) ?? undefined;
  url.searchParams.delete(SIGN_IN_TOKEN_PARAM);
  url.searchParams.delete(SIGN_IN_APP_PARAM);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  signInToken = token || undefined;
  signInLinkFailed = !token;
}

// The application slug the exchanged link named, for this session only: the console opens it
// only when it is one of the person's applications (matched against GET /v1/admin/me, never
// followed as an address).
export function linkedApplication(): string | undefined {
  return exchangedApplication;
}

// Where a visitor without a session signs in elsewhere: after a sign-out here, marked so that
// Pilo Cloud signs them out too.
export function signInElsewhere(signInUrl: string): string {
  if (!signedOutHere) return signInUrl;
  const url = new URL(signInUrl);
  url.searchParams.set(SIGNED_OUT_PARAM, '1');
  return url.toString();
}

export function signInLinkExpired(): boolean {
  return signInLinkFailed;
}

async function exchangeSignInToken(): Promise<ConsoleSession | undefined> {
  const token = signInToken;
  const application = linkApplication;
  signInToken = undefined;
  linkApplication = undefined;
  if (!token) return undefined;
  try {
    const session = await api<ConsoleSession>('POST', SESSION_EXCHANGE_API, { token });
    remember(session);
    exchangedApplication = application;
    return session;
  } catch {
    signInLinkFailed = true;
    return undefined;
  }
}

async function loadSession(): Promise<ConsoleSession | null> {
  const exchanged = await exchangeSignInToken();
  if (exchanged) return exchanged;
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

// Whether the signed-in person has a password here to change (not someone Pilo Cloud signs in).
export function usePasswordSignIn(): boolean {
  return useMe(true).data?.passwordSignIn !== false;
}

// Where a visitor without a session signs in, read once (public, before any session).
export function useConsoleSignIn() {
  return useQuery({
    queryKey: CONSOLE_SIGN_IN_QUERY_KEY,
    queryFn: () => get<ConsoleSignIn>(CONSOLE_API),
    staleTime: Infinity,
    retry: 1,
  });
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
      signInLinkFailed = false;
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
// application, so the next sign-in starts afresh.
export async function signOut(): Promise<void> {
  try {
    await api('DELETE', SESSION_API);
  } finally {
    signedOutHere = true;
    window.history.replaceState(null, '', `${consoleBasename()}${ROUTES.signIn}`);
    forgetOtherQueries();
    remember(null);
  }
}

// A 401 on any call: the session ended elsewhere.
export function sessionEnded(): void {
  forgetOtherQueries();
  remember(null);
}
