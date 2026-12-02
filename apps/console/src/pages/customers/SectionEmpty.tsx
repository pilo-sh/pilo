import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

// An empty section on an organization's page, compact as Stripe's « No metadata »: a dashed box
// one row tall, its icon, what is missing and why, and the action that fills it on the right.
// The page-level EmptyState stays for a whole page or list.
export function SectionEmpty({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-dashed border-border px-4 py-3.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-foreground-secondary">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-1 basis-48 flex-col">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description && (
          <p className="text-[13px] text-pretty text-foreground-secondary">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
