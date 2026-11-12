import type { VariantProps } from 'class-variance-authority';
import { cva } from 'class-variance-authority';

export const fieldVariants = cva(
  'w-full min-w-0 border-solid bg-(--field-bg) shadow-(--field-shadow) border-(length:--field-border-width) border-(color:--field-border-color) rounded-(--field-radius) px-(--field-px) font-(family-name:--field-font) text-foreground placeholder:text-faint transition-[border-color,box-shadow] outline-none focus-visible:border-(color:--field-focus-border) focus-visible:[outline:var(--field-focus-outline)] focus-visible:outline-offset-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive-border aria-invalid:[box-shadow:0_0_0_4px_color-mix(in_srgb,var(--destructive)_8%,transparent)]',
  {
    variants: {
      size: {
        sm: 'h-control-sm text-(length:--field-text-sm)',
        md: 'h-control-md text-(length:--field-text-md)',
        lg: 'h-control-lg rounded-[var(--field-radius-lg,var(--field-radius))] text-(length:--field-text-lg)',
        xl: 'h-control-xl rounded-[var(--field-radius-lg,var(--field-radius))] text-(length:--field-text-xl)',
      },
    },
    defaultVariants: { size: 'md' },
  },
);
export type FieldSize = NonNullable<VariantProps<typeof fieldVariants>['size']>;
