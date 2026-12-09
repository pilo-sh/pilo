import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shadcnstack/react/components/dropdown-menu';
import { ChevronsUpDown, Plus } from 'lucide-react';
import { loadConsole } from '@/app/routes';
import { ROUTES } from '@/app/routes.constants';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { useI18n } from '@/i18n/i18n';
import {
  useApplication,
  useApplications,
  usePasswordSignIn,
  usePlatformUrl,
} from '@/session/session';

// The application the console is open on, and the others the person administers (#327). Shown
// only to someone with more than one: a self-hosted instance has its default application alone.
// Another one opens at its overview, the console loaded again under its slug. In cloud mode a
// developer the platform signs in also creates one from here, so the menu shows with a single
// application too (ADR-022 § 3); the instance's own admins have no account on the platform.
export function ApplicationSwitcher() {
  const { t } = useI18n();
  const open = useApplication();
  const applications = useApplications();
  const developer = !usePasswordSignIn();
  const creates = usePlatformUrl() !== null && developer;
  if (applications.length < 2 && !creates) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-sm outline-none hover:bg-sidebar-accent focus-ring"
        aria-label={t('shell.applications.switch', { name: open.name })}
      >
        <EntityAvatar seed={open.id} label={open.name} shape="square" size="sm" />
        <span className="min-w-0 flex-1 truncate font-medium">{open.name}</span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {t('shell.applications.label')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={open.id}
          onValueChange={(id) => {
            const chosen = applications.find((one) => one.id === id);
            if (chosen && chosen.id !== open.id) {
              loadConsole(`/${chosen.slug}/`);
            }
          }}
        >
          {applications.map((application) => (
            <DropdownMenuRadioItem key={application.id} value={application.id} className="gap-2">
              <EntityAvatar
                seed={application.id}
                label={application.name}
                shape="square"
                size="sm"
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{application.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {t(`roles.${application.role}`)}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {creates && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => loadConsole(ROUTES.newApplication)}>
              <Plus aria-hidden="true" />
              {t('shell.applications.new')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
