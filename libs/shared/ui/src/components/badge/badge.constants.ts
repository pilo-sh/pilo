import { cva } from 'class-variance-authority';

export const badgeVariants = cva(
  'inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-ring aria-invalid:ring-destructive-border aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90',
        secondary:
          'border-transparent bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90',
        destructive:
          'border-transparent bg-destructive text-destructive-foreground [a&]:hover:bg-destructive/90 ',
        outline: 'text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        // state tones for statuses and stat deltas (« +12 % ») — soft surface, readable text
        success: 'border-transparent bg-success-soft text-success-foreground',
        warning: 'border-transparent bg-warning-soft text-warning-foreground',
        info: 'border-transparent bg-info-soft text-info-foreground',
        // soft tones for labels and categories, each on a pair the theme build checks at 4.5:1
        muted: 'border-transparent bg-muted text-muted-foreground',
        brand: 'border-transparent bg-brand-soft text-brand-text',
        danger: 'border-transparent bg-destructive-soft text-destructive',
        accent: 'border-transparent bg-accent-soft text-accent-text',
      },
      // sm: the data tag (10px text, the theme's tag radius), md: the pill
      size: {
        sm: 'rounded-tag px-1.5 py-px text-2xs [&>svg]:size-2.5',
        md: '',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  },
);
