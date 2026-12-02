import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

// A key or a unit as the API knows it: mono, in a hairline chip.
export function Code({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <code
      title={title}
      className="inline-flex w-fit max-w-full items-center rounded-md border border-border bg-muted px-1.5 py-px font-mono text-xs break-all text-foreground"
    >
      {children}
    </code>
  );
}

// A list's first cell: the object's icon tile, its name, and a muted line under it (its key or
// its description), as Stripe's product rows.
export function NameCell({
  icon: Icon,
  name,
  meta,
}: {
  icon: LucideIcon;
  name: ReactNode;
  meta: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-foreground-secondary"
      >
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-col items-start gap-0.5">
        <span className="font-medium break-words">{name}</span>
        <span className="min-w-0 text-[13px] break-words text-foreground-secondary">{meta}</span>
      </div>
    </div>
  );
}
