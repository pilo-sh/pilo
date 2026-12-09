import { useQuery } from '@tanstack/react-query';
import type { RouteObject } from 'react-router';
import { ROUTES } from '@/app/routes.constants';
import type { RouteName } from '@/app/routes.types';
import { get } from '@/lib/api';
import { CONSOLE_API } from '@/lib/api.constants';
import { queryClient } from '@/lib/query-client.constants';
import type { ConsoleAbility } from '@/lib/roles.types';
import {
  CONSOLE_MODE_QUERY_KEY,
  INSTANCE_LEVEL_ABILITIES,
  INSTANCE_LEVEL_ROUTES,
  SELF_HOSTED,
} from './mode.constants';
import type { ConsoleMode, ConsoleSettings } from './mode.types';

// The console's mode: the one place that says whether it serves a self-hosted instance or an
// operated one (ADR-022 §§ 3, 8). It is read from the instance once, before any session, and
// everything that differs between the two asks here: the router, the menus, the words, and the
// components that show something of the instance itself. Nothing else reads the platform's
// address or guesses from who is signed in.

export function modeOf(settings: ConsoleSettings): ConsoleMode {
  return settings.platformUrl ? { kind: 'cloud', platformUrl: settings.platformUrl } : SELF_HOSTED;
}

async function loadMode(): Promise<ConsoleMode> {
  return modeOf(await get<ConsoleSettings>(CONSOLE_API));
}

// The read itself, for the console's root, which waits for it before it shows a page.
export function useConsoleModeQuery() {
  return useQuery({
    queryKey: CONSOLE_MODE_QUERY_KEY,
    queryFn: loadMode,
    staleTime: Infinity,
    retry: 1,
  });
}

// The mode, for everything under the root. A mode that cannot be read leaves the console as
// self-hosted: its own sign-in is shown, and the API decides.
export function useConsoleMode(): ConsoleMode {
  return useConsoleModeQuery().data ?? SELF_HOSTED;
}

// The same outside React.
export async function consoleMode(): Promise<ConsoleMode> {
  try {
    return await queryClient.fetchQuery({
      queryKey: CONSOLE_MODE_QUERY_KEY,
      queryFn: loadMode,
      staleTime: Infinity,
    });
  } catch {
    return SELF_HOSTED;
  }
}

// Whether the people who sign in here manage the instance itself: its health, its first run, its
// admins and their passwords. In cloud mode they manage an application and see none of it.
export function managesInstance(mode: ConsoleMode): boolean {
  return mode.kind === 'self-hosted';
}

export function useManagesInstance(): boolean {
  return managesInstance(useConsoleMode());
}

// The platform's address in cloud mode, null otherwise: for the cloud pages' calls.
export function usePlatformUrl(): string | null {
  const mode = useConsoleMode();
  return mode.kind === 'cloud' ? mode.platformUrl : null;
}

// Whether a page exists in a mode: every page but the instance-level ones in cloud mode.
export function hasRoute(mode: ConsoleMode, route: RouteName): boolean {
  return managesInstance(mode) || !INSTANCE_LEVEL_ROUTES.includes(route);
}

// Whether an ability can be held at all in a mode, whatever the role.
export function hasAbility(mode: ConsoleMode, ability: ConsoleAbility): boolean {
  return managesInstance(mode) || !INSTANCE_LEVEL_ABILITIES.includes(ability);
}

// A router's pages in a mode: those that do not exist there are no route at all, so their
// addresses fall to the not-found page like any unknown one.
export function routesOf(mode: ConsoleMode, routes: readonly RouteObject[]): RouteObject[] {
  if (managesInstance(mode)) return [...routes];
  const absent = new Set<string>(INSTANCE_LEVEL_ROUTES.map((route) => ROUTES[route]));
  const present: RouteObject[] = [];
  for (const route of routes) {
    if (route.path !== undefined && absent.has(route.path)) continue;
    present.push(
      route.children
        ? ({ ...route, children: routesOf(mode, route.children) } as RouteObject)
        : route,
    );
  }
  return present;
}
