// The spinner: a ring whose top quarter takes the text color — the design system's Spinner.
// Its accessible name is a prop (the design system has no texts): an app passes its own, translated. Server component.
import * as React from 'react';
import { cn } from '../../lib/utils';

type Props = React.ComponentProps<'span'> & { label?: string };

export function Spinner({ label = 'Loading', className, ...props }: Props) {
  return (
    <span
      data-slot="spinner"
      role="status"
      aria-label={label}
      className={cn(
        'inline-block size-3.25 shrink-0 animate-spinner rounded-full border-2 border-current/25 border-t-current',
        className,
      )}
      {...props}
    />
  );
}
