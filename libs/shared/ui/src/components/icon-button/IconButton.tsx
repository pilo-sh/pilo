'use client';
// A button that is only an icon — the design system's IconButton. Its name is required (it becomes
// the aria-label); outline by default; `shape="round"` makes a circle; `pressed` a toggle (aria-pressed); `tooltip`
// shows the name with Radix Tooltip on hover and keyboard focus (never a native title). The icon is 12px at xs and
// 16px elsewhere, overridable by a size-* class. Client: the tooltip and pressed state live here.
import * as React from 'react';
import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { Slot as SlotPrimitive } from 'radix-ui';
import { cn } from '../../lib/utils';
import { buttonVariants, type ButtonVariants } from '../button';
import type { IconButtonSize } from '.';

// The same squares as the Vue package renders, pixel for pixel (its deprecated Button icon sizes are not exported).
const squares: Record<IconButtonSize, string> = {
  xs: "size-6 [&_svg:not([class*='size-'])]:size-3",
  sm: 'size-control-sm',
  md: 'size-control-md',
  lg: 'size-control-lg',
};

type Props = React.ComponentProps<'button'> & {
  label: string;
  variant?: ButtonVariants['variant'];
  size?: IconButtonSize;
  shape?: 'round';
  tooltip?: boolean;
  pressed?: boolean;
  asChild?: boolean;
};

export function IconButton({
  label,
  variant = 'outline',
  size = 'md',
  shape,
  tooltip,
  pressed,
  asChild = false,
  className,
  ...props
}: Props) {
  const Comp = asChild ? SlotPrimitive.Slot : 'button';
  const button = (
    <Comp
      data-slot="icon-button"
      data-variant={variant}
      data-size={size}
      data-shape={shape}
      data-state={pressed === undefined ? undefined : pressed ? 'on' : 'off'}
      aria-label={label}
      aria-pressed={pressed}
      className={cn(
        buttonVariants({ variant, size: null }),
        squares[size],
        shape === 'round' && 'rounded-full',
        className,
      )}
      {...props}
    />
  );
  if (!tooltip) return button;
  return (
    <TooltipPrimitive.Provider>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{button}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            data-slot="tooltip-content"
            sideOffset={6}
            className="bg-foreground text-background z-50 rounded-control px-2.5 py-1 text-xs shadow-(--shadow-popover)"
          >
            {label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
