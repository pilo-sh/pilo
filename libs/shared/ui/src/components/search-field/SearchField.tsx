'use client';
// The search field of a list: secondary background, no border, a button to clear it.
// Controlled: the host owns the query.
import * as React from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../../lib/utils';

type Props = Omit<React.ComponentProps<'input'>, 'onChange' | 'value'> & {
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  clearLabel?: string;
};

export function SearchField({
  value,
  onValueChange,
  placeholder,
  clearLabel = 'Clear',
  className,
  ...props
}: Props) {
  return (
    <label
      data-slot="search-field"
      className={cn(
        'flex h-control-xl max-w-90 flex-[1_1_260px] items-center gap-2.5 rounded-field bg-secondary pr-3 pl-3.5 text-muted-foreground transition-shadow focus-within:shadow-[0_0_0_2px_var(--ring),0_0_0_5px_var(--brand-ring)]',
        className,
      )}
    >
      <Search size={15} aria-hidden="true" />
      {/* name, id, autocomplete… land on the input itself: the field answers for the form, the label only frames it. */}
      <input
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        {...props}
        className="min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label={clearLabel}
          className="grid size-5.5 place-items-center rounded-pill bg-background text-muted-foreground"
          onClick={() => onValueChange('')}
        >
          <X size={12} aria-hidden="true" />
        </button>
      ) : null}
    </label>
  );
}
