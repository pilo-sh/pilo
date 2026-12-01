import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { ToggleGroup, ToggleGroupItem } from '@shadcnstack/react/components/toggle-group';
import { CircleAlert } from 'lucide-react';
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
