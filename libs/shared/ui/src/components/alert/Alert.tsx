// The framed message (an error, a stock note, a success) — the design system's Alert family.
// Server components: no state, no handlers.
import * as React from 'react';
import { cn } from '../../lib/utils';
import { alertVariants, type AlertVariants } from '.';

type AlertProps = React.ComponentProps<'div'> & { variant?: AlertVariants['variant'] };

export function Alert({ variant, className, ...props }: AlertProps) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn('col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight', className)}
      {...props}
    />
  );
}

export function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn('text-muted-foreground col-start-2 text-sm [&_p]:leading-relaxed', className)}
      {...props}
    />
  );
}
