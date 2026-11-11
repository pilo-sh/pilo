import type { VariantProps } from 'class-variance-authority';
import { cva } from 'class-variance-authority';

export { default as Button } from './Button.vue';

export const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-(--button-radius) font-(family-name:--control-font) font-(--control-weight) [text-transform:var(--control-case)] tracking-(--control-tracking) transition-[background-color,border-color,color,box-shadow,transform,translate,opacity] disabled:pointer-events-none disabled:opacity-60 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-ring aria-invalid:ring-destructive-border aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          'border-solid bg-(--button-bg) text-(--button-fg) border-(length:--button-border-width) border-(color:--button-border-color) [box-shadow:var(--button-shadow)] font-(--button-weight) hover:bg-(--button-bg-hover) hover:text-(--button-fg-hover) hover:[box-shadow:var(--button-shadow-hover)] hover:[translate:var(--button-move-hover)] active:[translate:var(--button-move-active)] active:[box-shadow:var(--button-shadow-active)] disabled:bg-disabled disabled:text-disabled-foreground disabled:border-transparent disabled:[box-shadow:none] disabled:opacity-100',
        brand:
          'bg-brand text-brand-foreground font-semibold hover:bg-brand-hover focus-ring disabled:opacity-50',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90 ',
        outline:
          'border border-border bg-background text-foreground hover:border-border-strong hover:shadow-(--shadow-lift) hover:-translate-y-px',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary-hover hover:text-foreground',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-brand-text underline-offset-4 hover:underline',
        glass:
          'border border-foreground/20 text-foreground bg-background/70 supports-[backdrop-filter]:bg-background/15 supports-[backdrop-filter]:backdrop-blur-md hover:bg-background/80 supports-[backdrop-filter]:hover:bg-background/25',
      },
      size: {
        default: 'min-h-control-md px-(--control-px-md) py-1.5 text-(length:--control-text-md) has-[>svg]:px-[calc(var(--control-px-md)-4px)]',
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: 'min-h-control-sm gap-1.5 px-(--control-px-sm) py-1 text-(length:--control-text-sm) has-[>svg]:px-[calc(var(--control-px-sm)-2px)]',
        lg: 'min-h-control-lg rounded-(--button-radius-lg) px-(--control-px-lg) py-2.5 text-(length:--control-text-lg)',
        xl: 'min-h-control-xl rounded-(--button-radius-lg) px-(--control-px-xl) py-3 text-(length:--control-text-xl)',
        icon: 'size-control-md text-(length:--control-text-md)',
        'icon-xs': "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-control-sm text-(length:--control-text-sm)',
        'icon-lg': 'size-control-lg rounded-(--button-radius-lg) text-(length:--control-text-lg)',
      },
      shape: {
        round: 'rounded-full',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);
export type ButtonVariants = VariantProps<typeof buttonVariants>;
export type ButtonSize = NonNullable<ButtonVariants['size']>;
export type ButtonIconSize = Extract<ButtonSize, `icon${string}`>;
export const isIconSize = (size: ButtonVariants['size']): size is ButtonIconSize =>
  typeof size === 'string' && size.startsWith('icon');
