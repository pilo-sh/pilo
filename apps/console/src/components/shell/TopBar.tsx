import { SidebarTrigger } from '@shadcnstack/react/components/sidebar';
import { useLocation } from 'react-router';
import { navTrail } from '@/app/nav';
import { useI18n } from '@/i18n/i18n';
import { AccountMenu } from './AccountMenu';

// Above every page: where it sits (section / page), the menu on a small screen, and the signed-in
// person's avatar at the right.
export function TopBar() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const trail = navTrail(pathname);
  const page = trail.page ? t(trail.page) : undefined;
  // A section whose first page bears its name (Products / Products) reads once.
  const section = trail.section && t(trail.section) !== page ? t(trail.section) : undefined;

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border-soft px-4 md:px-8">
      <SidebarTrigger label={t('shell.openMenu')} className="md:hidden" />
      <nav aria-label={t('shell.breadcrumb')} className="min-w-0">
        <ol className="flex items-center text-sm">
          {section && (
            <li className="flex items-center text-muted-foreground">
              {section}
              <span className="px-2 text-faint" aria-hidden="true">
                /
              </span>
            </li>
          )}
          {page && (
            <li className="truncate font-medium text-foreground" aria-current="page">
              {page}
            </li>
          )}
        </ol>
      </nav>
      <div className="ml-auto shrink-0">
        <AccountMenu />
      </div>
    </header>
  );
}
