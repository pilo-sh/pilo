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
import { Kbd } from '@shadcnstack/react/components/kbd';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { MAIN_NAV, SETTINGS_NAV } from '@/app/nav.constants';
import type { NavItem } from '@/app/nav.types';
import { ROUTES } from '@/app/routes.constants';
import type { RouteName } from '@/app/routes.types';
import { useI18n } from '@/i18n/i18n';
import { APPLE_PLATFORM, SEARCH_KEY } from './shell.constants';
import { searchScore } from './search.rules';

// The sidebar's search (Polar-like): a field beside the mark that opens a palette of the
// console's pages, also on ⌘K / Ctrl+K. Typing a section's name finds its pages too.
export function SearchPalette() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const apple = APPLE_PLATFORM.test(navigator.userAgent);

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

  function go(route: RouteName) {
    setOpen(false);
    void navigate(ROUTES[route]);
  }

  function item(entry: NavItem, section: string, Icon = entry.icon) {
    return (
      <CommandItem
        key={entry.id}
        value={`${section} ${t(`nav.items.${entry.id}`)}`}
        onSelect={() => go(entry.route)}
      >
        {Icon && <Icon aria-hidden="true" />}
        {t(`nav.items.${entry.id}`)}
      </CommandItem>
    );
  }

  const pages = MAIN_NAV.filter((entry) => !entry.items && entry.route);
  const sections = MAIN_NAV.filter((entry) => entry.items);
  const settings = t('nav.entries.settings');

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background pr-1.5 pl-2.5 text-sm text-muted-foreground transition-colors outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Search className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate text-left">{t('shell.search.label')}</span>
        <Kbd aria-hidden="true">{apple ? '⌘K' : 'Ctrl K'}</Kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="overflow-hidden p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>{t('shell.search.label')}</DialogTitle>
            <DialogDescription>{t('shell.search.description')}</DialogDescription>
          </DialogHeader>
          <Command filter={searchScore}>
            <CommandInput placeholder={t('shell.search.placeholder')} />
            <CommandList>
              <CommandEmpty>{t('shell.search.empty')}</CommandEmpty>
              <CommandGroup heading={t('shell.search.pages')}>
                {pages.map((entry) => (
                  <CommandItem
                    key={entry.id}
                    value={t(`nav.entries.${entry.id}`)}
                    onSelect={() => go(entry.route as RouteName)}
                  >
                    <entry.icon aria-hidden="true" />
                    {t(`nav.entries.${entry.id}`)}
                  </CommandItem>
                ))}
              </CommandGroup>
              {sections.map((entry) => {
                const section = t(`nav.entries.${entry.id}`);
                return (
                  <CommandGroup key={entry.id} heading={section}>
                    {entry.items?.map((page) => item(page, section, page.icon ?? entry.icon))}
                  </CommandGroup>
                );
              })}
              {SETTINGS_NAV.map((group) => (
                <CommandGroup
                  key={group.id}
                  heading={`${settings} · ${t(`nav.groups.${group.id}`)}`}
                >
                  {group.items.map((page) =>
                    item(page, `${settings} ${t(`nav.groups.${group.id}`)}`),
                  )}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
