import { CONSOLE_BASENAME, ROUTES } from './routes.constants';
import type { RouteName } from './routes.types';

// A page's address, its `:name` segments filled (and encoded) from params.
export function routePath(
  name: RouteName,
  params: Readonly<Record<string, string | number>> = {},
): string {
  return ROUTES[name].replace(/:(\w+)/g, (match, key: string) =>
    key in params ? encodeURIComponent(String(params[key])) : match,
  );
}

// Loads the console again at an address under its base: entering another application, or leaving
// one, starts from fresh reads so that nothing of one is shown under another.
// Leaves the console for another site (a sign-in provider): the address is the platform's answer.
export function leaveConsole(url: string): void {
  window.location.assign(url);
}

export function loadConsole(path: string): void {
  window.location.assign(`${consoleBasename()}${path}`);
}

// The router's basename, read from the address the console was opened at: /console under it,
// otherwise the root of the console's own host (#323). The assets stay under /console/assets.
export function consoleBasename(pathname = window.location.pathname): string {
  return pathname === CONSOLE_BASENAME || pathname.startsWith(`${CONSOLE_BASENAME}/`)
    ? CONSOLE_BASENAME
    : '';
}
