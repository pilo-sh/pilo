import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

// What a page or a list shows before it has anything: an icon tile, a title, one line, and the
// one action that fills it.
export function EmptyState({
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
    <div className="flex flex-col items-center gap-3 rounded-card border border-border px-6 py-14 text-center">
      <span className="flex size-10 items-center justify-center rounded-lg border border-border bg-muted text-foreground-secondary">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="flex max-w-sm flex-col gap-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description && (
          <p className="text-sm text-pretty text-foreground-secondary">{description}</p>
        )}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
