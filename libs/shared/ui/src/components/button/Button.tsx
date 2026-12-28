import * as React from 'react';
import { Slot as SlotPrimitive } from 'radix-ui';
import { cn } from '../../lib/utils';
import { buttonVariants, type ButtonVariants } from '.';

type Props = React.ComponentProps<'button'> & {
  variant?: ButtonVariants['variant'];
  size?: ButtonVariants['size'];
  /** Renders the child element instead of a <button>, like reka-ui's asChild. */
  asChild?: boolean;
};

export function Button({ variant, size, asChild = false, className, ...props }: Props) {
  const Comp = asChild ? SlotPrimitive.Slot : 'button';
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
