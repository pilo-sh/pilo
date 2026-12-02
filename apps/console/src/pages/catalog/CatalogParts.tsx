import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { ToggleGroup, ToggleGroupItem } from '@shadcnstack/react/components/toggle-group';
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { StatusBadge } from '@/components/patterns/StatusBadge';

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

// A choice among a few values as segments: the kind of an offer, a price's type, a timing.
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

// Active or not: an offer, a price, a market.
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

// A table with nothing in it yet, said in one line rather than a full empty state.
export function NoneLine({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-card border border-border px-4 py-3 text-sm text-foreground-secondary">
      {children}
    </p>
  );
}
