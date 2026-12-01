import { cn } from '@shadcnstack/react/lib/utils';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

// A menu entry: icon and words, 30 px high, the open one in full ink.
export function NavLinkItem({
  to,
  icon: Icon,
  active,
  children,
  end,
}: {
  to: string;
  icon?: LucideIcon | undefined;
  active: boolean;
  children: ReactNode;
  end?: ReactNode;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex h-8 items-center gap-2.5 rounded-md pr-2 pl-2.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active
          ? 'bg-sidebar-accent font-medium text-brand-text'
          : 'text-foreground-secondary hover:bg-sidebar-accent hover:text-foreground',
      )}
    >
      {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {end}
    </Link>
  );
}

// A section's pages, under a guide line; the open one is marked on the line.
export function NavSubItem({
  to,
  active,
  children,
}: {
  to: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex h-7 items-center rounded-md px-2 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'font-medium text-brand-text' : 'text-foreground-secondary hover:text-foreground',
      )}
    >
      <span
        className={cn(
          'absolute top-1 -left-2.5 h-5 w-0.5 rounded-full bg-brand',
          active ? 'opacity-100' : 'opacity-0',
        )}
        aria-hidden="true"
      />
      <span className="truncate">{children}</span>
    </Link>
  );
}
