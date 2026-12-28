'use client';
// Pill tabs with an optional counter (filters of a list) — the design system's FilterTabs. On a phone,
// the row scrolls sideways. The row's padding leaves room for the focus ring, which the sideways scroll would
// otherwise clip. v-model becomes value/onValueChange.
import * as React from 'react';

type Props<T extends string> = {
  options: { id: T; label: string; count?: number }[];
  label: string;
  value: T;
  onValueChange?: (value: T) => void;
};

export function FilterTabs<T extends string>({ options, label, value, onValueChange }: Props<T>) {
  return (
    <div
      data-slot="filter-tabs"
      className="relative inline-flex max-w-full min-w-0 gap-0.5 overflow-x-auto rounded-field border p-1 [scrollbar-width:none]"
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="focus-ring inline-flex h-control-sm shrink-0 items-center gap-1.5 rounded-control px-3 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-secondary aria-pressed:font-semibold aria-pressed:text-foreground"
          aria-pressed={option.id === value}
          onClick={() => onValueChange?.(option.id)}
        >
          {/* the Vue render puts one space after the label (counter or not) and none between buttons */}
          {option.label}{' '}
          {option.count !== undefined ? (
            <em className="rounded-pill bg-secondary-hover px-1.5 text-[10px] not-italic text-foreground-secondary">
              {option.count}
            </em>
          ) : null}
        </button>
      ))}
    </div>
  );
}
