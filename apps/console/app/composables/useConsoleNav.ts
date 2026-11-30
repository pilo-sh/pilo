import { CONSOLE_NAV, CONSOLE_ROUTES, SETTINGS_NAV } from '~/console.constants';
import type { NavEntry, NavGroup, NavItem, NavItemDefinition } from '~/console.types';

// The sidebar as the signed-in admin sees it: words from the console's messages, links from the
// block host, so a page the admin's role may not open is left out (and an entry or a group left
// without a page disappears). The current entry is the one holding the current page; on a
// settings page, the settings menu replaces the main one.
export function useConsoleNav() {
  const { t } = useI18n();
  const route = useRoute();
  const host = useBlockHost();

  const item = (definition: NavItemDefinition): NavItem[] => {
    const to = host.href(definition.route);
    return to
      ? [{ id: definition.id, label: t(`nav.items.${definition.id}`), to, icon: definition.icon }]
      : [];
  };

  const settingsGroups = computed<NavGroup[]>(() =>
    SETTINGS_NAV.map((group) => ({
      id: group.id,
      label: t(`nav.groups.${group.id}`),
      items: group.items.flatMap(item),
    })).filter((group) => group.items.length > 0),
  );

  const entries = computed<NavEntry[]>(() =>
    CONSOLE_NAV.flatMap((definition) => {
      const pages = definition.settings
        ? settingsGroups.value.flatMap((group) => group.items)
        : (definition.items ?? []).flatMap(item);
      const to = definition.route ? host.href(definition.route) : pages[0]?.to;
      return to
        ? [
            {
              id: definition.id,
              label: t(`nav.entries.${definition.id}`),
              icon: definition.icon,
              to,
              pages,
              section: definition.items !== undefined,
              settings: definition.settings === true,
              attention: mostSevereAlert(pages.map((page) => page.attention)),
            },
          ]
        : [];
    }),
  );

  const matches = (to: string) =>
    to === CONSOLE_ROUTES.overview
      ? route.path === to
      : route.path === to || route.path.startsWith(`${to}/`);

  const current = computed(() =>
    entries.value.find((entry) =>
      entry.pages.length > 0 ? entry.pages.some((page) => matches(page.to)) : matches(entry.to),
    ),
  );

  return { entries, settingsGroups, current, matches };
}
