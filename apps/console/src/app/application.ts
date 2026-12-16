import { matchPath } from 'react-router';
import { hasRoute } from '@/mode/mode';
import type { ConsoleMode } from '@/mode/mode.types';
import type { AdminApplication } from '@/session/session.types';
import {
  ENTRY_ROUTES,
  NEXT_FORBIDDEN,
  NEXT_ORIGIN,
  NEXT_PARAM,
  OUTSIDE_APPLICATION,
} from './application.constants';
import type { OpenedApplication } from './application.types';
import { ROUTES } from './routes.constants';
import type { RouteName } from './routes.types';

// The page to return to after signing in (#397). The visitor's address is kept in `next` while
// they sign in, and anybody can write a link with one: it is followed only when it is a path of
// this console (never another origin, however it is spelled) that names a page of the console's
// mode. Anything else, and the console opens its default page.

// The path a `next` holds, when it is a path of this origin and nothing else: not an absolute
// address, not `//host`, no backslash, no control character.
function pathOf(next: string | null): URL | undefined {
  if (!next?.startsWith('/') || next.startsWith('//') || NEXT_FORBIDDEN.test(next)) {
    return undefined;
  }
  try {
    const url = new URL(next, NEXT_ORIGIN);
    return url.origin === NEXT_ORIGIN && !url.pathname.startsWith('//') ? url : undefined;
  } catch {
    return undefined;
  }
}

// The application a path without one opens: the one last opened (#460) while the person still
// administers it, else the default one, else the first.
function fallbackOf(
  applications: readonly AdminApplication[],
  last: string | undefined,
): AdminApplication | undefined {
  return (
    applications.find((one) => one.id === last) ??
    applications.find((one) => one.default) ??
    applications[0]
  );
}

// Whether a path, under an application, is one of the mode's pages.
export function namesPage(mode: ConsoleMode, pathname: string): boolean {
  return (Object.keys(ROUTES) as RouteName[]).some(
    (name) =>
      !ENTRY_ROUTES.includes(name) &&
      hasRoute(mode, name) &&
      matchPath(ROUTES[name], pathname) !== null,
  );
}

// Signed out, the applications are not known yet: a path is worth keeping when it names a page,
// alone or after a first segment that may be an application's slug. Signed in, pageAfterSignIn
// decides.
export function mayNamePage(mode: ConsoleMode, pathname: string): boolean {
  const [, , ...rest] = pathname.split('/');
  return namesPage(mode, pathname) || namesPage(mode, `/${rest.join('/')}`);
}

// The application and the page a `next` names: a page of the mode, under an application the
// person administers when its first segment is one's slug, under the default one otherwise.
// Undefined when it names no such page: an unknown path, a page of the other mode, an
// application of somebody else, another origin.
export function pageAfterSignIn(
  next: string | null,
  applications: readonly AdminApplication[],
  mode: ConsoleMode,
  last?: string,
): OpenedApplication | undefined {
  const url = pathOf(next);
  const fallback = fallbackOf(applications, last);
  if (!url || !fallback) return undefined;
  const [, first = '', ...rest] = url.pathname.split('/');
  const named = applications.find((one) => one.slug === first);
  const pathname = named ? `/${rest.join('/')}` : url.pathname;
  if (!namesPage(mode, pathname)) return undefined;
  return { application: named ?? fallback, page: `${pathname}${url.search}${url.hash}` };
}

// The application an address opens (#327): its first segment when it is the slug of one the
// person administers, otherwise the one last opened or the default one, the address kept as the page under it. So a link
// written before applications (/products) opens the default application's page. An address of a
// page outside any application in the console's mode (its sign-in, the first run or the sign-up),
// once signed in, opens the page its `next` names (pageAfterSignIn), or the default page.
// Undefined when the person administers no application.
export function openApplication(
  address: string,
  applications: readonly AdminApplication[],
  mode: ConsoleMode,
  last?: string,
): OpenedApplication | undefined {
  const outside = OUTSIDE_APPLICATION[mode.kind];
  const fallback = fallbackOf(applications, last);
  if (!fallback) return undefined;
  const url = new URL(address, NEXT_ORIGIN);
  const page = (path: string) => `${path}${url.search}${url.hash}`;
  if (outside.includes(url.pathname)) {
    return (
      pageAfterSignIn(url.searchParams.get(NEXT_PARAM), applications, mode, last) ?? {
        application: fallback,
        page: '/',
      }
    );
  }
  const [, first = '', ...rest] = url.pathname.split('/');
  const named = applications.find((one) => one.slug === first);
  if (named) return { application: named, page: page(`/${rest.join('/')}`) };
  return { application: fallback, page: page(url.pathname) };
}
