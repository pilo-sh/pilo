import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '@shadcnstack/react/components/sidebar';
import { ArrowLeft, Box, Settings } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { MAIN_NAV, SETTINGS_NAV } from '@/app/nav.constants';
import { ROUTES } from '@/app/routes.constants';
import type { RouteName } from '@/app/routes.types';
import { useI18n } from '@/i18n/i18n';
import { AccountMenu } from './AccountMenu';

// Whether a page is open, or one under it: the overview only on itself.
function matches(pathname: string, route: RouteName): boolean {
  const path = ROUTES[route];
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);
}

const SETTINGS_ROUTES: readonly RouteName[] = SETTINGS_NAV.flatMap((group) =>
  group.items.map((item) => item.route),
);

// The console's menu: the main one, or the settings one on a settings page. A section shows its
// pages under it.
export function AppSidebar() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const inSettings = SETTINGS_ROUTES.some((route) => matches(pathname, route));

  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader>
        <Link to={ROUTES.overview} className="flex items-center gap-2 px-2 py-1.5">
          <span className="flex size-6 items-center justify-center rounded-control bg-primary text-primary-foreground">
            <Box className="size-3.5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold">{t('shell.name')}</span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        {inSettings ? (
          <>
            <SidebarGroup>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild>
                    <Link to={ROUTES.overview}>
                      <ArrowLeft aria-hidden="true" />
                      {t('shell.leaveSettings')}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
            {SETTINGS_NAV.map((group) => (
              <SidebarGroup key={group.id}>
                <SidebarGroupLabel>{t(`nav.groups.${group.id}`)}</SidebarGroupLabel>
                <SidebarMenu>
                  {group.items.map((item) => (
                    <SidebarMenuItem key={item.id}>
                      <SidebarMenuButton asChild isActive={matches(pathname, item.route)}>
                        <Link to={ROUTES[item.route]}>
                          {item.icon && <item.icon aria-hidden="true" />}
                          {t(`nav.items.${item.id}`)}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroup>
            ))}
          </>
        ) : (
          <SidebarGroup>
            <SidebarMenu>
              {MAIN_NAV.map((entry) => {
                const first = entry.route ?? entry.items?.[0]?.route ?? 'overview';
                const active = entry.items
                  ? entry.items.some((item) => matches(pathname, item.route))
                  : matches(pathname, first);
                return (
                  <SidebarMenuItem key={entry.id}>
                    <SidebarMenuButton asChild isActive={active && !entry.items}>
                      <Link to={ROUTES[first]}>
                        <entry.icon aria-hidden="true" />
                        {t(`nav.entries.${entry.id}`)}
                      </Link>
                    </SidebarMenuButton>
                    {entry.items && active && (
                      <SidebarMenuSub>
                        {entry.items.map((item) => (
                          <SidebarMenuSubItem key={item.id}>
                            <SidebarMenuSubButton asChild isActive={matches(pathname, item.route)}>
                              <Link to={ROUTES[item.route]}>{t(`nav.items.${item.id}`)}</Link>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        {!inSettings && (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild>
                <Link to={ROUTES[SETTINGS_ROUTES[0] ?? 'signInSettings']}>
                  <Settings aria-hidden="true" />
                  {t('nav.entries.settings')}
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
        <AccountMenu />
      </SidebarFooter>
    </Sidebar>
  );
}
