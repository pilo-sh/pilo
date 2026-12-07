import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@shadcnstack/react/components/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@shadcnstack/react/components/dialog';
import { Button } from '@shadcnstack/react/components/button';
import { Kbd } from '@shadcnstack/react/components/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@shadcnstack/react/components/tooltip';
import { Building2, Package, Search, User } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useSettingsNav } from '@/app/nav';
import { MAIN_NAV } from '@/app/nav.constants';
import { routePath } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import type { RouteName } from '@/app/routes.types';
import { useI18n } from '@/i18n/i18n';
import { organizationTitle } from '@/pages/customers/customers.helpers';
import type { AccountsLocationState } from '@/pages/customers/customers.types';
import { useSearchRecords } from './search.queries';
import { searchScore } from './search.rules';
import { APPLE_PLATFORM, SEARCH_KEY } from './shell.constants';
import type { SearchPageGroup } from './shell.types';

// The sidebar's search (Polar-like): an icon button beside the mark that opens a palette, also on ⌘K /
// Ctrl+K. It finds the console's pages (typing a section's name finds its pages too) and, from
// two characters, the application's accounts, organizations and products.
export function SearchPalette() {
  const settingsNav = useSettingsNav();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const records = useSearchRecords(typed, open);
  const shortcut = APPLE_PLATFORM.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() === SEARCH_KEY && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setTyped('');
  }

  function go(path: string, state?: AccountsLocationState) {
    changeOpen(false);
    void navigate(path, { state });
  }

  // Every page, grouped as the menus are; then those whose name or section matches.
  const settings = t('nav.entries.settings');
  const groups: SearchPageGroup[] = [
    {
      heading: t('shell.search.pages'),
      pages: MAIN_NAV.filter((entry) => !entry.items && entry.route).map((entry) => ({
        id: entry.id,
        label: t(`nav.entries.${entry.id}`),
        section: '',
        route: entry.route as RouteName,
        icon: entry.icon,
      })),
    },
    ...MAIN_NAV.filter((entry) => entry.items).map((entry) => {
      const section = t(`nav.entries.${entry.id}`);
      return {
        // « Pages · Produits »: apart from the products found, under « Produits ».
        heading: `${t('shell.search.pages')} · ${section}`,
        pages: (entry.items ?? []).map((page) => ({
          id: page.id,
          label: t(`nav.items.${page.id}`),
          section,
          route: page.route,
          icon: page.icon ?? entry.icon,
        })),
      };
    }),
    ...settingsNav.map((group) => {
      const section = `${settings} · ${t(`nav.groups.${group.id}`)}`;
      return {
        heading: section,
        pages: group.items.map((page) => ({
          id: page.id,
          label: t(`nav.items.${page.id}`),
          section,
          route: page.route,
          icon: page.icon,
        })),
      };
    }),
  ]
    .map((group) => ({
      heading: group.heading,
      pages: group.pages.filter((page) => searchScore(`${page.section} ${page.label}`, typed) > 0),
    }))
    .filter((group) => group.pages.length > 0);

  const found =
    groups.length +
    records.accounts.length +
    records.organizations.length +
    records.products.length;

  // The highlight goes back to the first line whenever the list's head changes, also when the
  // records arrive after the pages.
  const first =
    records.accounts[0]?.id ??
    records.organizations[0]?.id ??
    records.products[0]?.id ??
    (groups[0] ? `${groups[0].heading} ${groups[0].pages[0]?.id}` : '');
  const [selected, setSelected] = useState(first);
  const [head, setHead] = useState(first);
  if (first !== head) {
    setHead(first);
    setSelected(first);
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`${t('shell.search.label')} (${shortcut})`}
            onClick={() => setOpen(true)}
          >
            <Search aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {t('shell.search.label')} <Kbd>{shortcut}</Kbd>
        </TooltipContent>
      </Tooltip>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="overflow-hidden p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>{t('shell.search.label')}</DialogTitle>
            <DialogDescription>{t('shell.search.description')}</DialogDescription>
          </DialogHeader>
          {/* The palette filters itself: the pages here, the records at the API. */}
          <Command shouldFilter={false} value={selected} onValueChange={setSelected}>
            <CommandInput
              value={typed}
              onValueChange={setTyped}
              placeholder={t('shell.search.placeholder')}
            />
            <CommandList>
              {found === 0 && (
                <CommandEmpty>
                  {records.loading ? t('shell.search.loading') : t('shell.search.empty')}
                </CommandEmpty>
              )}
              {records.accounts.length > 0 && (
                <CommandGroup heading={t('shell.search.accounts')}>
                  {records.accounts.map((account) => (
                    <Result
                      key={account.id}
                      value={account.id}
                      icon={User}
                      label={account.email}
                      detail={account.firstName}
                      onSelect={() => go(ROUTES.accounts, { account })}
                    />
                  ))}
                </CommandGroup>
              )}
              {records.organizations.length > 0 && (
                <CommandGroup heading={t('shell.search.organizations')}>
                  {records.organizations.map((one) => (
                    <Result
                      key={one.id}
                      value={one.id}
                      icon={Building2}
                      label={organizationTitle(t, {
                        name: one.name,
                        ownerEmail: one.owner?.email ?? null,
                      })}
                      detail={one.name ? (one.owner?.email ?? '') : ''}
                      onSelect={() =>
                        go(routePath('customerOrganization', { organization: one.id }))
                      }
                    />
                  ))}
                </CommandGroup>
              )}
              {records.products.length > 0 && (
                <CommandGroup heading={t('shell.search.products')}>
                  {records.products.map((product) => (
                    <Result
                      key={product.id}
                      value={product.id}
                      icon={Package}
                      label={product.name}
                      detail={product.key}
                      onSelect={() => go(routePath('product', { product: product.key }))}
                    />
                  ))}
                </CommandGroup>
              )}
              {groups.map((group) => (
                <CommandGroup key={group.heading} heading={group.heading}>
                  {group.pages.map((page) => (
                    <Result
                      key={`${group.heading} ${page.id}`}
                      value={`${group.heading} ${page.id}`}
                      icon={page.icon}
                      label={page.label}
                      onSelect={() => go(ROUTES[page.route])}
                    />
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}

// One line of the palette: its icon, its name, and what tells it apart, in grey.
function Result({
  value,
  icon: Icon,
  label,
  detail,
  onSelect,
}: {
  value: string;
  icon?: LucideIcon;
  label: string;
  detail?: string;
  onSelect: () => void;
}) {
  return (
    <CommandItem value={value} onSelect={onSelect}>
      {Icon && <Icon aria-hidden="true" />}
      <span className="truncate">{label}</span>
      {detail && <span className="ml-auto truncate text-xs text-muted-foreground">{detail}</span>}
    </CommandItem>
  );
}
