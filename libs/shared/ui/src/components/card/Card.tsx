// The card family — the design system's card/. Server components, same classes.
import * as React from 'react';
import { Slot as SlotPrimitive } from 'radix-ui';
import { cn } from '../../lib/utils';
import { cardVariants, type CardVariants } from '.';

const div = (slot: string, base: string) =>
  function CardPart({ className, ...props }: React.ComponentProps<'div'>) {
    return <div data-slot={slot} className={cn(base, className)} {...props} />;
  };

type CardProps = React.ComponentProps<'div'> & {
  variant?: CardVariants['variant'];
  size?: CardVariants['size'];
  /** Renders the child (a link, an article) with the card's classes, like reka-ui's asChild. */
  asChild?: boolean;
};

export function Card({ variant, size, asChild = false, className, ...props }: CardProps) {
  const Comp = asChild ? SlotPrimitive.Slot : 'div';
  return (
    <Comp
      data-slot="card"
      data-variant={variant}
      data-size={size}
      className={cn(cardVariants({ variant, size }), className)}
      {...props}
    />
  );
}
export const CardHeader = div(
  'card-header',
  '@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-1.5 px-[var(--card-p,--spacing(6))] has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-[var(--card-p,--spacing(6))]',
);
export const CardContent = div('card-content', 'px-[var(--card-p,--spacing(6))]');
export const CardFooter = div(
  'card-footer',
  'flex items-center px-[var(--card-p,--spacing(6))] [.border-t]:pt-[var(--card-p,--spacing(6))]',
);
export const CardAction = div(
  'card-action',
  'col-start-2 row-span-2 row-start-1 self-start justify-self-end',
);

export function CardTitle({ className, ...props }: React.ComponentProps<'h3'>) {
  return (
    <h3 data-slot="card-title" className={cn('leading-none font-semibold', className)} {...props} />
  );
}
export function CardDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      data-slot="card-description"
      className={cn('text-muted-foreground text-sm', className)}
      {...props}
    />
  );
}
