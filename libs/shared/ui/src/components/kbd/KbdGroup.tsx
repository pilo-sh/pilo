// Keys in sequence (⌘ K) — the design system's KbdGroup. Server component.
import * as React from 'react';
import { cn } from '../../lib/utils';

export function KbdGroup({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn('inline-flex items-center gap-1', className)}
      {...props}
    />
  );
}
