import { cva } from 'class-variance-authority';
import type { FieldVariant } from './controls.types';

// The face of a field, when whoever writes the form chooses it rather than the theme: outlined, filled or reduced to a
// line. Each sets the field's variables on the element, so it also works from a wrapper (a form, a fieldset): every
// field inside takes it. They read the theme's colours, shadows and density only.
export const FIELD_VARIANTS = ['outline', 'filled', 'underline'] as const;

export const fieldFace: Record<FieldVariant, string> = {
  outline:
    '[--field-bg:var(--background)] [--field-border-width:1px] [--field-border-color:var(--input)] [--field-px:--spacing(3)] [--field-shadow:var(--shadow-xs)] [--field-focus-border:var(--ring)] [--field-ring:3px] [--field-radius:var(--radius-button)]',
  filled:
    '[--field-bg:var(--muted)] [--field-border-width:1px] [--field-border-color:var(--input)] [--field-px:--spacing(3)] [--field-shadow:none] [--field-focus-border:var(--ring)] [--field-ring:3px] [--field-radius:var(--radius-button)]',
  underline:
    '[--field-bg:transparent] [--field-border-width:0_0_1.5px_0] [--field-border-color:var(--border-strong)] [--field-px:0px] [--field-shadow:none] [--field-focus-border:var(--brand)] [--field-ring:0px] [--field-radius:0px]',
};

// A field (input, textarea, select, quantity): one look for all of them, drawn from the theme's values (a theme
// holds no field token; fieldFace sets the face a form asks for): outline, filled or underline; its face, its radius, its focus. The sizes follow the buttons'
// heights (h-control-*, in spacing units: a one-line field keeps a fixed height, browsers place its text by it), a
// large field its own radius (falling back to the field's for a theme generated before it), the text its own scale (a field's value is read, a little larger than a label). iOS keeps 16px
// (styles: no zoom on focus).
export const fieldVariants = cva(
  'w-full min-w-0 border-solid bg-[var(--field-bg,var(--background))] [box-shadow:var(--field-shadow,var(--shadow-xs))] border-[length:var(--field-border-width,1px)] border-[color:var(--field-border-color,var(--input))] rounded-[var(--field-radius,var(--radius-button))] px-[var(--field-px,--spacing(3))] font-sans text-sm text-foreground placeholder:text-faint transition-[border-color,box-shadow] outline-none focus-visible:border-[color:var(--field-focus-border,var(--ring))] focus-visible:[box-shadow:0_0_0_var(--field-ring,3px)_color-mix(in_oklab,var(--ring)_50%,transparent)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive-border aria-invalid:[box-shadow:0_0_0_4px_color-mix(in_srgb,var(--destructive)_8%,transparent)]',
  {
    variants: {
      size: {
        sm: 'h-control-sm',
        md: 'h-control-md',
        lg: 'h-control-lg',
        xl: 'h-control-xl',
      },
      // set by the form, not the theme (fieldFace); none: the theme's
      variant: fieldFace,
    },
    defaultVariants: { size: 'md' },
  },
);
