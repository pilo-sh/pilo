// The styled native <select> — the design system's NativeSelect. Server component: the platform
// does the picking, nothing to hydrate.
import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { fieldVariants, type FieldSize, type FieldVariant } from '../../lib/controls';

type Props = Omit<React.ComponentProps<'select'>, 'size'> & {
  size?: FieldSize;
  variant?: FieldVariant;
};

export function NativeSelect({ size, variant, className, ...props }: Props) {
  /** lands on the wrapper, which carries the field's width; select-only tweaks go through [&>select]: */
  return (
    <div
      className={cn(
        'group/native-select relative w-fit has-[select:disabled]:opacity-50',
        className,
      )}
      data-slot="native-select-wrapper"
    >
      <select
        data-slot="native-select"
        className={cn(fieldVariants({ size, variant }), 'appearance-none py-0 pr-9 cursor-pointer')}
        {...props}
      />
      <ChevronDown
        className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 opacity-50 select-none"
        aria-hidden="true"
        data-slot="native-select-icon"
      />
    </div>
  );
}
export function NativeSelectOption({ className, ...props }: React.ComponentProps<'option'>) {
  return (
    <option
      data-slot="native-select-option"
      className={cn('bg-popover text-popover-foreground', className)}
      {...props}
    />
  );
}
export function NativeSelectOptGroup(props: React.ComponentProps<'optgroup'>) {
  return <optgroup {...props} />;
}
