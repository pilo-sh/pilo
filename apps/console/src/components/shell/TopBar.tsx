import { SidebarTrigger } from '@shadcnstack/react/components/sidebar';
import { useLocation } from 'react-router';
import { navTrail } from '@/app/nav';
import { useI18n } from '@/i18n/i18n';

// Above every page: where it sits (section / page), and the menu on a small screen.
export function TopBar() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const trail = navTrail(pathname);
  const page = trail.page ? t(trail.page) : undefined;
  // A section whose first page bears its name (Offers / Offers) reads once.
  const section = trail.section && t(trail.section) !== page ? t(trail.section) : undefined;

  return (
    <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-border-soft px-4 md:px-6">
      <SidebarTrigger label={t('shell.openMenu')} className="md:hidden" />
      <nav aria-label={t('shell.breadcrumb')} className="min-w-0">
        <ol className="flex items-center text-[13px]">
          {section && (
            <li className="flex items-center text-muted-foreground">
              {section}
              <span className="px-2 text-faint" aria-hidden="true">
                /
              </span>
            </li>
          )}
          {page && (
            <li className="truncate font-semibold text-foreground" aria-current="page">
              {page}
            </li>
          )}
        </ol>
      </nav>
    </header>
  );
}
