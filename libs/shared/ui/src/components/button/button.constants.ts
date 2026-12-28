import { cva } from 'class-variance-authority';
import type { ButtonVariants, ButtonIconSize } from './button.types';

// The icon sizes are carried for parity with the Vue package (blocks still pass them),
// though a button that is only an icon is better served by IconButton; Vue's `shape` stays out.
export const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-button font-sans text-sm font-medium transition-[background-color,border-color,color,box-shadow,opacity] disabled:pointer-events-none disabled:opacity-60 disabled:[box-shadow:none] [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-ring aria-invalid:ring-destructive-border aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          // the main action, in the theme's primary; it carries the theme's smallest shadow; on hover its colour changes and nothing moves
          'bg-primary text-primary-foreground [box-shadow:var(--shadow-xs)] hover:bg-primary-hover disabled:bg-disabled disabled:text-disabled-foreground disabled:opacity-100',
        brand:
          'bg-brand text-brand-foreground [box-shadow:var(--shadow-xs)] hover:bg-brand-hover disabled:opacity-50',
        destructive:
          'bg-destructive text-destructive-foreground [box-shadow:var(--shadow-xs)] hover:bg-destructive/90',
        outline:
          'border border-border bg-background text-foreground [box-shadow:var(--shadow-xs)] hover:bg-accent hover:text-accent-foreground',
        secondary:
          'bg-secondary text-secondary-foreground [box-shadow:var(--shadow-xs)] hover:bg-secondary-hover hover:text-foreground',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-brand-text underline-offset-4 hover:underline',
        glass:
          // over a photo or a dark band: a translucent film of the local background, blurred where
          // backdrop-filter exists, a touch more opaque where it does not; no dark: — the tokens flip
          'border border-foreground/20 text-foreground bg-background/70 supports-[backdrop-filter]:bg-background/15 supports-[backdrop-filter]:backdrop-blur-md hover:bg-background/80 supports-[backdrop-filter]:hover:bg-background/25',
      },
      size: {
        default: 'min-h-control-md px-4 py-1.5 has-[>svg]:px-3',
        xs: "h-6 gap-1 px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: 'min-h-control-sm gap-1.5 px-3 py-1 has-[>svg]:px-2.5',
        lg: 'min-h-control-lg px-6 py-2 has-[>svg]:px-4',
        xl: 'min-h-control-xl px-8 py-2.5 text-base has-[>svg]:px-6',
        icon: 'size-control-md',
        'icon-xs': "size-6 [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-control-sm',
        'icon-lg': 'size-control-lg',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export const isIconSize = (size: ButtonVariants['size']): size is ButtonIconSize =>
  typeof size === 'string' && size.startsWith('icon');
