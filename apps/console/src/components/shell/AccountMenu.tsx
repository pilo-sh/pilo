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
import { LogOut, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { useConsoleMode } from '@/mode/mode';
import { signOut, useAdmin, useApplication } from '@/session/session';
import { THEME_PREFERENCES } from './shell.constants';
import type { ThemePreference } from './shell.types';
import { useTheme } from './useTheme';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

// The signed-in admin, at the sidebar's foot: who, their role in the open application, the theme,
// and signing out.
export function AccountMenu() {
  const { t } = useI18n();
  const admin = useAdmin();
  // The role shown is the one in the open application.
  const { role } = useApplication();
  const { preference, setPreference } = useTheme();
  const navigate = useNavigate();
  // A developer's account is the platform's (cloud mode); a self-hosted admin's is its password.
  const accountPage = useConsoleMode().kind === 'cloud' ? 'account' : 'accountPassword';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex w-full items-center gap-2.5 rounded-lg py-1 pr-2 pl-1.5 text-left outline-none hover:bg-sidebar-accent focus-ring"
        aria-label={t('shell.account', { name: admin.name })}
      >
        <span
          className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs"
          aria-hidden="true"
        >
          {initials(admin.name)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col text-xs">
          <span className="truncate font-medium">{admin.email}</span>
          <span className="truncate text-muted-foreground">{t(`roles.${role}`)}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate">{admin.name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">
            {admin.email} · {t(`roles.${role}`)}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigate(routePath(accountPage))}>
          <UserRound aria-hidden="true" />
          {t('shell.myAccount')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {t('shell.theme.label')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={preference}
          onValueChange={(value) => setPreference(value as ThemePreference)}
        >
          {THEME_PREFERENCES.map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {t(`shell.theme.${value}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut aria-hidden="true" />
          {t('shell.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
