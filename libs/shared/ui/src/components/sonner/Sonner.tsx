'use client';
// The toast outlet — the design system's Sonner, both on sonner. Same icons, same
// popover-token bridge; mount once near the root and call `toast()` from anywhere.
import * as React from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export function Toaster({ className, style, ...props }: ToasterProps & { className?: string }) {
  return (
    <Sonner
      data-slot="sonner"
      className={cn('toaster group', className)}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
          ...style,
        } as React.CSSProperties
      }
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: (
          <div>
            <Loader2Icon className="size-4 animate-spin" />
          </div>
        ),
        close: <XIcon className="size-4" />,
      }}
      {...props}
    />
  );
}
