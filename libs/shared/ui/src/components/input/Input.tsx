// The text field, wearing the theme's field face — the design system's Input. Controlled or
// uncontrolled the React way (value/defaultValue/onChange). Server component.
import * as React from 'react';
import { cn } from '../../lib/utils';
import { fieldVariants, type FieldSize, type FieldVariant } from '../../lib/controls';

type Props = Omit<React.ComponentProps<'input'>, 'size'> & {
  size?: FieldSize;
  variant?: FieldVariant;
};

export function Input({ size, variant, className, ...props }: Props) {
  return (
    <input
      data-slot="input"
      placeholder=" "
      className={cn(
        fieldVariants({ size, variant }),
        'py-1 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground selection:bg-brand/20',
        className,
      )}
      {...props}
    />
  );
}
