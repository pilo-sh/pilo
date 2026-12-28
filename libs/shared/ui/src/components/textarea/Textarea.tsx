// The multi-line field, same field face as Input — the design system's Textarea. Server component.
import * as React from 'react';
import { cn } from '../../lib/utils';
import { fieldVariants, type FieldSize, type FieldVariant } from '../../lib/controls';

type Props = React.ComponentProps<'textarea'> & { size?: FieldSize; variant?: FieldVariant };

export function Textarea({ size, variant, className, ...props }: Props) {
  return (
    <textarea
      data-slot="textarea"
      placeholder=" "
      className={cn(
        fieldVariants({ size, variant }),
        'flex field-sizing-content h-auto min-h-16 rounded-[min(var(--field-radius,var(--radius-button)),var(--radius))] py-2',
        className,
      )}
      {...props}
    />
  );
}
