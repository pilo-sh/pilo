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
        'flex h-[30px] items-center gap-2.5 rounded-lg pr-2 pl-2.5 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active
          ? 'bg-sidebar-accent font-medium text-foreground'
          : 'text-foreground-secondary hover:bg-sidebar-accent hover:text-foreground',
      )}
    >
      {Icon && <Icon className="size-[15px] shrink-0" aria-hidden="true" />}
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
        'relative flex h-7 items-center rounded-lg px-2 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'text-foreground' : 'text-foreground-secondary hover:text-foreground',
      )}
    >
      <span
        className={cn(
          'absolute top-1.5 -left-2.5 h-4 w-px bg-foreground',
          active ? 'opacity-100' : 'opacity-0',
        )}
        aria-hidden="true"
      />
      <span className="truncate">{children}</span>
    </Link>
  );
}
