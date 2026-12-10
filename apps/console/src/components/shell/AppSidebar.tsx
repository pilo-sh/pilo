import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from '@shadcnstack/react/components/sidebar';
import { ArrowLeft, BookOpen, Settings } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { matches, settingsHome, settingsItemAt, useSettingsNav } from '@/app/nav';
import { MAIN_NAV } from '@/app/nav.constants';
import { ROUTES } from '@/app/routes.constants';
import { useI18n } from '@/i18n/i18n';
import { ApplicationSwitcher } from './ApplicationSwitcher';
import { NavLinkItem, NavSubItem } from './NavLinkItem';
import { SearchPalette } from './SearchPalette';
import { PiloMark } from '@/components/brand/PiloLogo';
import { API_DOCS_PATH } from './shell.constants';

// The console's single menu (Polar-like): the mark and the search on top, one list of entries where only the
// open section shows its pages, and the documentation and the open application at the foot (the
// account sits at the top bar's right). On a settings
// page, the settings menu replaces it.
export function AppSidebar() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const setting = settingsItemAt(pathname);
  const settings = setting !== undefined;
  const settingsNav = useSettingsNav();

  return (
    <Sidebar variant="sidebar" collapsible="offcanvas" className="border-r border-sidebar-border">
      <SidebarHeader className="p-3 pb-0">
        <div className="flex items-center justify-between gap-2">
          <Link
            to={ROUTES.overview}
            className="flex size-8 shrink-0 items-center justify-center rounded-md outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PiloMark className="size-5 text-foreground" />
          </Link>
          <SearchPalette />
        </div>
      </SidebarHeader>

      <SidebarContent className="px-3 pt-3.5">
        {settings ? (
          <nav aria-label={t('nav.entries.settings')} className="flex flex-col gap-4">
            <NavLinkItem to={ROUTES.overview} icon={ArrowLeft} active={false}>
              <span className="sr-only">{t('shell.leaveSettings')} · </span>
              {t('nav.entries.settings')}
            </NavLinkItem>
            {settingsNav.map((group) => (
              <div key={group.id} className="flex flex-col gap-0.5">
                <p className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">
                  {t(`nav.groups.${group.id}`)}
                </p>
                <ul className="flex flex-col gap-0.5">
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <NavLinkItem
                        to={ROUTES[item.route]}
                        icon={item.icon}
                        active={item.id === setting?.id}
                      >
                        {t(`nav.items.${item.id}`)}
                      </NavLinkItem>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        ) : (
          <nav aria-label={t('shell.menu')}>
            <ul className="flex flex-col gap-0.5">
              {MAIN_NAV.map((entry) => {
                const first = entry.route ?? entry.items?.[0]?.route ?? 'overview';
                const open = entry.items
                  ? entry.items.some((item) => matches(pathname, item.route))
                  : matches(pathname, first);
                return (
                  <li key={entry.id}>
                    <NavLinkItem
                      to={ROUTES[first]}
                      icon={entry.icon}
                      // A section reads in full ink while open; its page carries the mark.
                      active={open && !entry.items}
                    >
                      <span
                        className={open && entry.items ? 'font-medium text-foreground' : undefined}
                      >
                        {t(`nav.entries.${entry.id}`)}
                      </span>
                    </NavLinkItem>
                    {entry.items && open && (
                      <div className="pt-0.5 pb-1 pl-[17px]">
                        <ul className="flex flex-col border-l border-border pl-2.5">
                          {entry.items.map((item) => (
                            <li key={item.id}>
                              <NavSubItem
                                to={ROUTES[item.route]}
                                active={matches(pathname, item.route)}
                              >
                                {t(`nav.items.${item.id}`)}
                              </NavSubItem>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
              <li>
                <NavLinkItem to={ROUTES[settingsHome(settingsNav)]} icon={Settings} active={false}>
                  {t('nav.entries.settings')}
                </NavLinkItem>
              </li>
            </ul>
          </nav>
        )}
      </SidebarContent>

      <SidebarFooter className="gap-0.5 p-3">
        <a
          href={API_DOCS_PATH}
          target="_blank"
          rel="noreferrer"
          className="flex h-8 items-center gap-2.5 rounded-md pr-2 pl-2.5 text-sm text-foreground-secondary transition-colors outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BookOpen className="size-4" aria-hidden="true" />
          {t('shell.documentation')}
        </a>
        <ApplicationSwitcher />
      </SidebarFooter>
    </Sidebar>
  );
}
