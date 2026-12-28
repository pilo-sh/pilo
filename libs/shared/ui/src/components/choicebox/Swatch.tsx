'use client';
// A choice as a swatch — the design system's Swatch: a color disc (`color`), a thumbnail or size
// text as children, required accessible `label`, 36px touch target (`lg` 48px for amounts), `caption` under the
// pastille. `disabled` cannot be picked; `soldOut` looks the same but stays selectable (« notify me »).
import * as React from 'react';
import { cn } from '../../lib/utils';
import { useChoicebox } from './ChoiceboxGroup';

type Props = {
  value: string;
  label: string;
  color?: string;
  size?: 'md' | 'lg';
  soldOut?: boolean;
  disabled?: boolean;
  caption?: React.ReactNode;
  inputProps?: React.ComponentProps<'input'>;
  className?: string;
  children?: React.ReactNode;
};

export function Swatch({
  value,
  label,
  color,
  size = 'md',
  soldOut,
  disabled,
  caption,
  inputProps,
  className,
  children,
}: Props) {
  const group = useChoicebox();
  return (
    <label
      data-slot="swatch"
      className={cn('inline-flex min-w-0 flex-col items-center gap-1', className)}
    >
      <span
        data-slot="swatch-face"
        className={cn(
          'relative inline-grid place-items-center rounded-pill border border-border bg-background font-medium text-foreground hover:border-border-strong has-[input:checked]:border-(--brand) has-[input:checked]:ring-1 has-[input:checked]:ring-(--brand) has-[input:disabled]:hover:border-border',
          size === 'lg' ? 'h-12 min-w-12 px-3 text-base' : 'h-9 min-w-9 px-1.5 text-sm',
          (disabled || soldOut) && 'opacity-50 hover:border-border',
        )}
      >
        <input
          {...inputProps}
          type={group.type}
          className="focus-ring absolute inset-0 size-full cursor-pointer appearance-none rounded-pill border-0 bg-transparent disabled:cursor-default"
          name={group.name}
          value={value}
          checked={group.isChecked(value)}
          required={group.required}
          disabled={disabled}
          aria-label={label}
          onChange={() => group.toggle(value)}
        />
        {children ?? (
          <span
            className={cn('rounded-pill border border-border', size === 'lg' ? 'size-8' : 'size-6')}
            style={color ? { background: color } : undefined}
          />
        )}
        {disabled || soldOut ? (
          <span
            aria-hidden="true"
            className={cn(
              'absolute inset-0 m-auto h-px rotate-45 bg-border-strong',
              size === 'lg' ? 'w-9' : 'w-7',
            )}
          />
        ) : null}
      </span>
      {caption != null ? (
        <span className="text-muted-foreground max-w-20 text-center text-xs">{caption}</span>
      ) : null}
    </label>
  );
}
