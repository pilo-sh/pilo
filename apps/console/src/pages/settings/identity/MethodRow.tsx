import { Badge } from '@shadcnstack/react/components/badge';
import { Button } from '@shadcnstack/react/components/button';
import { cn } from '@shadcnstack/react/lib/utils';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useI18n } from '@/i18n/i18n';
import type { MethodState } from './identity.types';

// A method's state, a dot and a word: on, off, or always on.
export function MethodStateBadge({ state }: { state: MethodState }) {
  const { t } = useI18n();
  if (state === 'notSetUp') return null;
  return (
    <Badge variant={state === 'disabled' ? 'muted' : 'success'} dot>
      {t(`identity.methods.${state}`)}
    </Badge>
  );
}

// One sign-in method, as auth provider lists show it: its mark, its name and one line, its state
// and, for owners and admins, the button that opens it on the right. On a phone the state moves
// under the name.
export function MethodRow({
  mark,
  name,
  detail,
  mono,
  state,
  action,
}: {
  mark: ReactNode;
  name: string;
  detail: string;
  mono?: boolean;
  state: MethodState;
  action?: { to: string; label: string; name: string };
}) {
  return (
    <li className="flex items-center gap-4 px-4 py-3.5">
      {mark}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{name}</span>
        <span
          className={cn(
            'line-clamp-2 text-[13px] text-foreground-secondary sm:line-clamp-1',
            mono && 'font-mono text-xs break-all',
          )}
        >
          {detail}
        </span>
        {state !== 'notSetUp' && (
          <span className="mt-1 sm:hidden">
            <MethodStateBadge state={state} />
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <span className="hidden sm:inline-flex">
          <MethodStateBadge state={state} />
        </span>
        {action && (
          <Button asChild variant="outline" size="sm" className="min-w-22">
            <Link to={action.to} aria-label={`${action.label} · ${action.name}`}>
              {action.label}
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}
