// The state pill — the design system's Badge. `size="sm"` is the data tag (10px, the tag radius). `dot` puts a small disc of the text color before the
// words — a status at a glance (« Actif », « +12 % »). Server component: no state, no handlers.
import * as React from 'react';
import { Slot as SlotPrimitive } from 'radix-ui';
import { cn } from '../../lib/utils';
import { badgeVariants, type BadgeVariants } from '.';

type Props = React.ComponentProps<'span'> & {
  variant?: BadgeVariants['variant'];
  size?: BadgeVariants['size'];
  dot?: boolean;
  asChild?: boolean;
};

export function Badge({
  variant,
  size,
  dot,
  asChild = false,
  className,
  children,
  ...props
}: Props) {
  const Comp = asChild ? SlotPrimitive.Slot : 'span';
  return (
    <Comp
      data-slot="badge"
      className={cn(
        badgeVariants({ variant, size }),
        dot && 'before:size-1.5 before:shrink-0 before:rounded-full before:bg-current',
        className,
      )}
      {...props}
    >
      {children}
    </Comp>
  );
}
