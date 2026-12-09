import { usePasswordSignIn } from '@/session/session';
import { MAIN_NAV, SETTINGS_NAV } from './nav.constants';
import type { NavGroup, NavTrail } from './nav.types';
import { ROUTES } from './routes.constants';
import type { RouteName } from './routes.types';

// Whether a page is open, or one under it: the overview only on itself.
export function matches(pathname: string, route: RouteName): boolean {
  const path = ROUTES[route];
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);
}

// The settings menu replaces the main one on any settings page.
export function inSettings(pathname: string): boolean {
  return SETTINGS_NAV.some((group) => group.items.some((item) => matches(pathname, item.route)));
}

// The first settings page, where the main menu's Settings entry leads.
export function settingsHome(): RouteName {
  return SETTINGS_NAV[0]?.items[0]?.route ?? 'signInSettings';
}

// The breadcrumb never names the application: the section, then the page within it.
export function navTrail(pathname: string): NavTrail {
  for (const group of SETTINGS_NAV) {
    const item = group.items.find((one) => matches(pathname, one.route));
    if (item) return { section: 'nav.entries.settings', page: `nav.items.${item.id}` };
  }
  for (const entry of MAIN_NAV) {
    const item = entry.items?.find((one) => matches(pathname, one.route));
    if (item) return { section: `nav.entries.${entry.id}`, page: `nav.items.${item.id}` };
    if (entry.route && matches(pathname, entry.route)) return { page: `nav.entries.${entry.id}` };
  }
  return {};
}

// The settings menu the signed-in person sees: without a password here (the platform signs
// them in), no page to change it.
export function useSettingsNav(): readonly NavGroup[] {
  const password = usePasswordSignIn();
  return SETTINGS_NAV.map((group): NavGroup => ({
    id: group.id,
    items: group.items.filter((item) => password || item.route !== 'accountPassword'),
  })).filter((group) => group.items.length > 0);
}
