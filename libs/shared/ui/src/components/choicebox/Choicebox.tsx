'use client';
// A choice as a card — the design system's Choicebox: title as children, `description`, `price`,
// `badge`, `icon` as props (Vue's slots), checked styled by CSS alone (:has). With `indicator`, the real radio
// shows at the card's start in --brand, centered on the title's first line (calc((1lh − 1rem) / 2)). Extra input
// attributes go through `inputProps`.
import * as React from 'react';
import { cn } from '../../lib/utils';
import { useChoicebox } from './ChoiceboxGroup';

type Props = {
  value: string;
  indicator?: boolean;
  disabled?: boolean;
  description?: React.ReactNode;
  price?: React.ReactNode;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  inputProps?: React.ComponentProps<'input'>;
  className?: string;
  children?: React.ReactNode;
};

export function Choicebox({
  value,
  indicator,
  disabled,
  description,
  price,
  badge,
  icon,
  inputProps,
  className,
  children,
}: Props) {
  const group = useChoicebox();
  return (
    <label
      data-slot="choicebox"
      className={cn(
        'relative flex min-w-0 items-start gap-3 rounded-field border border-border bg-background p-3 text-sm hover:border-border-strong has-[input:checked]:border-(--brand) has-[input:checked]:ring-1 has-[input:checked]:ring-(--brand) has-[input:disabled]:opacity-60 has-[input:disabled]:hover:border-border',
        className,
      )}
    >
      <input
        {...inputProps}
        type={group.type}
        className={
          indicator
            ? 'focus-ring mt-[calc((1lh-1rem)/2)] size-4 shrink-0 cursor-pointer accent-(--brand) disabled:cursor-default'
            : 'focus-ring absolute inset-0 size-full cursor-pointer appearance-none rounded-field border-0 bg-transparent disabled:cursor-default'
        }
        name={group.name}
        value={value}
        checked={group.isChecked(value)}
        required={group.required}
        disabled={disabled}
        onChange={() => group.toggle(value)}
      />
      {icon}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 font-medium text-foreground">
          {children}
          {badge}
        </span>
        {description != null ? (
          <span className="text-muted-foreground text-xs">{description}</span>
        ) : null}
      </span>
      {price != null ? (
        <span className="ms-1 shrink-0 font-medium tabular-nums text-foreground">{price}</span>
      ) : null}
    </label>
  );
}
