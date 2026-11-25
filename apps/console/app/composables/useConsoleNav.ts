import { CONSOLE_NAV, CONSOLE_ROUTES } from '~/console.constants';
import type { NavSection } from '~/console.types';

// The rail and its submenus as the signed-in admin sees them: words from the console's messages,
// links from the block host, so a page the admin's role may not open is left out (and a group or a
// section left empty disappears). The current section is the one holding the current page.
export function useConsoleNav() {
  const { t } = useI18n();
  const route = useRoute();
  const host = useBlockHost();
  const { admins } = useAdmins();
  const { apiKeys } = useApiKeys();
  // The counts beside items, from the lists the console already loaded.
  const counts = computed<Record<string, number | undefined>>(() => ({
    admins: admins.value?.length,
    // The keys the API still accepts.
    apiKeys: apiKeys.value?.filter((key) => apiKeyState(key) === 'active').length,
  }));

  const sections = computed<NavSection[]>(() =>
    CONSOLE_NAV.flatMap((section) => {
      const groups = section.groups
        .map((group) => ({
          id: group.id,
          label: group.unlabelled ? undefined : t(`nav.groups.${group.id}`),
          items: group.items.flatMap((item) => {
            const to = host.href(item.route);
            return to
              ? [
                  {
                    id: item.id,
                    label: t(`nav.items.${item.id}`),
                    to,
                    icon: item.icon,
                    count: counts.value[item.id],
                  },
                ]
              : [];
          }),
        }))
        .filter((group) => group.items.length > 0);
      const to = section.groups.length > 0 ? groups[0]?.items[0]?.to : host.href(section.route);
      return to
        ? [
            {
              id: section.id,
              label: t(`nav.sections.${section.id}`),
              short: t(`nav.rail.${section.id}`),
              icon: section.icon,
              to,
              groups,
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
    sections.value.find((section) =>
      section.groups.length > 0
        ? section.groups.some((group) => group.items.some((item) => matches(item.to)))
        : matches(section.to),
    ),
  );

  return { sections, current, matches };
}
