import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { ToggleGroup, ToggleGroupItem } from '@shadcnstack/react/components/toggle-group';
import { cn } from '@shadcnstack/react/lib/utils';
import { CircleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { StatusCardItem } from './catalog.types';

// Small pieces the catalog's screens share.

// What the console refused before sending, worded: the sheet's own check, beside the API's errors.
export function FormProblem({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <Alert variant="destructive" role="alert">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>{message}</AlertTitle>
    </Alert>
  );
}

// A choice among a few values as segments: the kind of a product, a price's type, a timing.
// Pressing the chosen one again keeps it chosen.
export function SegmentedChoice<Value extends string>({
  value,
  options,
  label,
  labelledby,
  onChange,
  disabled,
  className,
}: {
  value: Value;
  options: readonly { value: Value; label: string }[];
  label?: string;
  labelledby?: string;
  onChange: (value: Value) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={0}
      value={value}
      disabled={disabled}
      aria-label={label}
      aria-labelledby={labelledby}
      className={className}
      onValueChange={(next) => {
        if (next) onChange(next as Value);
      }}
    >
      {options.map((option) => (
        <ToggleGroupItem key={option.value} value={option.value} className="flex-1">
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

// Active or not: a product, a price, a market.
export function ActiveBadge({ active, label }: { active: boolean; label: string }) {
  return <StatusBadge tone={active ? 'success' : 'neutral'}>{label}</StatusBadge>;
}

// A key or a code as the API knows it: mono, in a hairline chip.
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

// A small heading over one table of a tab, its lead beside it: « Default price  Used where… ».
export function InlineHeading({ title, lead }: { title: ReactNode; lead?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {lead && <p className="text-[13px] text-foreground-secondary">{lead}</p>}
    </div>
  );
}

// A table with nothing in it yet, said in one line under its heading rather than an empty box.
export function NoneLine({ children }: { children: ReactNode }) {
  return <p className="text-sm text-foreground-secondary">{children}</p>;
}

// A catalog object's tile, Stripe's product square: an icon on a hairline grey tile. sm in a row
// (32 px), lg in a page header (44 px).
export function ObjectTile({ icon: Icon, size = 'sm' }: { icon: LucideIcon; size?: 'sm' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center border border-border bg-muted text-foreground-secondary',
        size === 'lg' ? 'size-11 rounded-[10px]' : 'size-8 rounded-lg',
      )}
    >
      <Icon className={size === 'lg' ? 'size-5' : 'size-4'} />
    </span>
  );
}

// A list's statuses as cards (Stripe's All / Active / Archived): each says how many it holds,
// and pressing one filters the list on it.
export function StatusCards<Value extends string>({
  items,
  value,
  label,
  onChange,
}: {
  items: readonly StatusCardItem<Value>[];
  value: Value;
  label: string;
  onChange: (value: Value) => void;
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-3 gap-2 sm:gap-3">
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(item.value)}
            className={cn(
              'flex min-w-0 flex-col items-start gap-0.5 rounded-card border bg-card px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-4 sm:py-3',
              selected
                ? 'border-brand shadow-[inset_0_0_0_1px_var(--brand)]'
                : 'border-border hover:bg-muted/60',
            )}
          >
            <span
              className={cn(
                'truncate text-[13px] font-medium',
                selected ? 'text-brand-text' : 'text-foreground-secondary',
              )}
            >
              {item.label}
            </span>
            <span className="text-lg leading-6 font-semibold tabular-nums">{item.count}</span>
          </button>
        );
      })}
    </div>
  );
}

// A list's first cell: the object's tile, its name, and its key (and what else names it) muted
// under it, as Stripe's product rows.
export function NameCell({
  icon,
  name,
  meta,
}: {
  icon: LucideIcon;
  name: ReactNode;
  meta: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ObjectTile icon={icon} />
      <div className="flex min-w-0 flex-col items-start gap-0.5">
        <span className="flex flex-wrap items-center gap-2 font-medium break-words">{name}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-foreground-secondary">
          {meta}
        </span>
      </div>
    </div>
  );
}

// A key in a muted line: mono, without a chip.
export function KeyText({ children }: { children: ReactNode }) {
  return <span className="truncate font-mono text-xs">{children}</span>;
}
