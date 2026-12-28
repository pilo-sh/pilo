import { cva } from 'class-variance-authority';

export const alertVariants = cva(
  'relative w-full rounded-lg border px-4 py-3 text-sm grid has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] grid-cols-[0_1fr] has-[>svg]:gap-x-3 gap-y-0.5 items-start [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current',
  {
    variants: {
      variant: {
        default: 'bg-card text-card-foreground',
        destructive:
          'text-destructive bg-card [&>svg]:text-current *:data-[slot=alert-description]:text-destructive/90',
        // cart messages, stock alerts (the blocks package): the theme's state families, soft surface and readable text
        success:
          'bg-success-soft text-success-foreground border-success-border [&>svg]:text-current *:data-[slot=alert-description]:text-success-foreground/90',
        warning:
          'bg-warning-soft text-warning-foreground border-warning-border [&>svg]:text-current *:data-[slot=alert-description]:text-warning-foreground/90',
        info: 'bg-info-soft text-info-foreground border-info-border [&>svg]:text-current *:data-[slot=alert-description]:text-info-foreground/90',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);
