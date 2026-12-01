import { cn } from '@shadcnstack/react/lib/utils';
import { NavLink } from 'react-router';
import type { PageTab } from './patterns.types';

// A detail page's tabs, each its own route: the address says which one is open.
export function PageTabs({
  tabs,
  label,
  active,
}: {
  tabs: readonly PageTab[];
  label: string;
  // The open tab's id, when a sheet's address sits under another tab's (or none).
  active?: string;
}) {
  return (
    <nav
      aria-label={label}
      className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none]"
    >
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end ?? true}
          className={({ isActive }) =>
            cn(
              'border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
              (active === undefined ? isActive : tab.id === active)
                ? 'border-foreground text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )
          }
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="ml-1.5 font-mono text-xs text-muted-foreground tabular-nums">
              {tab.count}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
