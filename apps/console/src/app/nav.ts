import { ROLE_ABILITIES } from '@/lib/roles.constants';
import { hasAbility, hasRoute, useConsoleMode } from '@/mode/mode';
import { useOpenApplication } from '@/session/session';
import { MAIN_NAV, SETTINGS_NAV } from './nav.constants';
import type { NavGroup, NavItem, NavTrail } from './nav.types';
import { ROUTES } from './routes.constants';
import type { RouteName } from './routes.types';

// Whether a page is open, or one under it: the overview only on itself.
export function matches(pathname: string, route: RouteName): boolean {
  const path = ROUTES[route];
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);
}

// The settings page open, if one is: the deepest that matches, so /account/security is Security,
// not the profile at /account.
export function settingsItemAt(pathname: string): NavItem | undefined {
  let found: NavItem | undefined;
  for (const item of SETTINGS_NAV.flatMap((group) => group.items)) {
    if (
      matches(pathname, item.route) &&
      ROUTES[item.route].length > (found ? ROUTES[found.route].length : -1)
    ) {
      found = item;
    }
  }
  return found;
}

// The settings menu replaces the main one on any settings page.
export function inSettings(pathname: string): boolean {
  return settingsItemAt(pathname) !== undefined;
}

// The first settings page of the console's mode, where the main menu's Settings entry leads.
export function settingsHome(nav: readonly NavGroup[]): RouteName {
  return nav[0]?.items[0]?.route ?? 'signInSettings';
}

// The breadcrumb never names the application: the section, then the page within it.
export function navTrail(pathname: string): NavTrail {
  const setting = settingsItemAt(pathname);
  if (setting) return { section: 'nav.entries.settings', page: `nav.items.${setting.id}` };
  for (const entry of MAIN_NAV) {
    const item = entry.items?.find((one) => matches(pathname, one.route));
    if (item) return { section: `nav.entries.${entry.id}`, page: `nav.items.${item.id}` };
    if (entry.route && matches(pathname, entry.route)) return { page: `nav.entries.${entry.id}` };
  }
  return {};
}

// The settings menu in the console's mode: only the pages that exist there, and no group left
// without one.
export function useSettingsNav(): readonly NavGroup[] {
  const mode = useConsoleMode();
  const role = useOpenApplication()?.role;
  const able = (item: NavItem) =>
    !item.ability ||
    (role !== undefined &&
      ROLE_ABILITIES[role].includes(item.ability) &&
      hasAbility(mode, item.ability));
  return SETTINGS_NAV.map((group): NavGroup => ({
    id: group.id,
    items: group.items.filter(
      (item) =>
        hasRoute(mode, item.route) && (!item.cloudOnly || mode.kind === 'cloud') && able(item),
    ),
  })).filter((group) => group.items.length > 0);
}
