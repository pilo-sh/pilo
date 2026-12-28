'use client';
// The progress bar — the design system's Progress, on Radix. Radix adds aria-valuetext="68%" that
// reka never writes; aria-valuenow already carries the value, so it is silenced by default (pass your own to add one).
// reka names the bar with its percentage (aria-label="40%"): the same here, unless the host names it (aria-label or
// aria-labelledby). The fill is the share of `max`, not of 100.
import * as React from 'react';
import { Progress as ProgressPrimitive } from 'radix-ui';
import { cn } from '../../lib/utils';
import { progressSize, progressTone, type ProgressSize, type ProgressTone } from '.';

type Props = React.ComponentProps<typeof ProgressPrimitive.Root> & {
  tone?: ProgressTone;
  size?: ProgressSize;
};

export function Progress({
  className,
  value,
  max = 100,
  tone = 'primary',
  size = 'md',
  ...props
}: Props) {
  const pct = typeof value === 'number' && max > 0 ? (value / max) * 100 : 0;
  const named = props['aria-label'] != null || props['aria-labelledby'] != null;
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      data-tone={tone === 'primary' ? undefined : tone}
      aria-valuetext={undefined}
      {...(!named && typeof value === 'number' ? { 'aria-label': `${Math.round(pct)}%` } : {})}
      className={cn(
        progressTone[tone].track,
        'relative',
        progressSize[size],
        'w-full overflow-hidden rounded-full',
        className,
      )}
      value={value}
      max={max}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(progressTone[tone].bar, 'h-full w-full flex-1 transition-all')}
        style={{ transform: `translateX(-${100 - pct}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}
