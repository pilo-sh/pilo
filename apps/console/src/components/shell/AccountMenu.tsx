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
import { LogOut } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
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

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex size-8 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium outline-none hover:border-border-strong focus-ring"
        aria-label={t('shell.account', { name: admin.name })}
      >
        <span aria-hidden="true">{initials(admin.name)}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate">{admin.name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">
            {admin.email} · {t(`roles.${role}`)}
          </span>
        </DropdownMenuLabel>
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
